import {
  Body,
  Controller,
  HttpCode,
  Inject,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { createValidationPipe } from '../common/pipes/validation.pipe';
import { AuthService, AuthResult } from './auth.service';
import { AuthSessionsService } from './auth-sessions.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { RefreshDto } from './dto/refresh.dto';
import { LoginThrottledException } from './login-throttled.exception';
import { PublicSignupGuard } from './public-signup.guard';
import { CsrfHeaderGuard, SessionRequestGuard } from './session-request.guard';
import { SESSION_CONFIG, SessionConfig } from './session-config';
import {
  buildClearCookie,
  buildRefreshCookie,
  isCookieSecure,
  readRefreshCookie,
} from './session-cookie';

const pipe = createValidationPipe();

@Controller('auth')
export class AuthController {
  constructor(
    private authService: AuthService,
    private sessions: AuthSessionsService,
    @Inject(SESSION_CONFIG) private sessionConfig: SessionConfig,
  ) {}

  @Post('register')
  @UseGuards(PublicSignupGuard)
  register(@Body(pipe) dto: RegisterDto) {
    return this.authService.register(
      dto.email,
      dto.password,
      dto.workshopName,
      dto.displayName,
    );
  }

  @Post('login')
  @UseGuards(CsrfHeaderGuard)
  async login(
    @Body(pipe) dto: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    try {
      const result = await this.authService.login(
        dto.email,
        dto.password,
        {
          rememberMe: dto.rememberMe,
          isApp: dto.isApp,
          userAgent: req.headers['user-agent'],
        },
        req.ip, // respeta `trust proxy` (TRUST_PROXY)
      );
      return this.respondWithSession(req, res, result);
    } catch (error) {
      if (error instanceof LoginThrottledException) {
        res.setHeader('Retry-After', String(error.retryAfterSeconds));
        res.setHeader('Cache-Control', 'no-store');
      }
      throw error;
    }
  }

  /**
   * Sin JWT: se autentica con la cookie `gt_refresh`. Cualquier 401 borra la cookie. El cuerpo es
   * opcional: `{ isApp: true }` sube la familia a app instalada (D-436).
   */
  @Post('refresh')
  @HttpCode(200)
  @UseGuards(SessionRequestGuard)
  async refresh(
    @Body(pipe) dto: RefreshDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    try {
      const raw = readRefreshCookie(req);
      if (!raw) throw new UnauthorizedException();
      const result = await this.authService.refresh(raw, {
        userAgent: req.headers['user-agent'],
        ip: req.ip,
        isApp: dto.isApp === true,
      });
      return this.respondWithSession(req, res, result);
    } catch (error) {
      if (error instanceof UnauthorizedException) this.clearCookie(req, res);
      throw error;
    }
  }

  /** Sin JWT. Revoca la familia del refresh y borra la cookie; responde 204 siempre. */
  @Post('logout')
  @HttpCode(204)
  @UseGuards(SessionRequestGuard)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const raw = readRefreshCookie(req);
    if (raw) await this.sessions.revokeFamily(raw);
    res.setHeader('Cache-Control', 'no-store');
    this.clearCookie(req, res);
  }

  private respondWithSession(req: Request, res: Response, result: AuthResult) {
    const { session } = result;
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader(
      'Set-Cookie',
      buildRefreshCookie(session.refreshToken, {
        secure: isCookieSecure(req, this.sessionConfig),
        path: this.sessionConfig.cookiePath,
        maxAgeSeconds: session.maxAgeSeconds,
      }),
    );
    return { access_token: result.access_token };
  }

  private clearCookie(req: Request, res: Response) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader(
      'Set-Cookie',
      buildClearCookie({
        secure: isCookieSecure(req, this.sessionConfig),
        path: this.sessionConfig.cookiePath,
      }),
    );
  }
}
