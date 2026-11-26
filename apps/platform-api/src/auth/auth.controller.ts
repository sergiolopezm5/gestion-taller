import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Response } from 'express';
import { AuthContext, PlatformRequest } from '../common/auth-context';
import { Auth, PartialSession, Public, Roles } from '../common/decorators';
import { clearSessionCookie, setSessionCookie } from '../common/http/cookie';
import { requestMeta } from '../common/http/request-meta';
import { AuthService } from './auth.service';
import { ChangePasswordDto, CodeDto, LoginDto, TotpDto } from './dto/auth.dto';
import { AuthRateLimitGuard } from './rate-limit.guard';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @UseGuards(AuthRateLimitGuard)
  @Post('login')
  @HttpCode(200)
  async login(
    @Body() dto: LoginDto,
    @Req() req: PlatformRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.auth.login(
      dto.email,
      dto.password,
      requestMeta(req),
    );
    setSessionCookie(res, result.token, result.expiresAt);
    return { next: result.next, mustChangePassword: result.mustChangePassword };
  }

  @PartialSession()
  @Roles('OWNER', 'SUPPORT')
  @UseGuards(AuthRateLimitGuard)
  @Post('totp')
  @HttpCode(200)
  async totp(
    @Auth() auth: AuthContext,
    @Body() dto: TotpDto,
    @Req() req: PlatformRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const session = await this.auth.verifySecondFactor(
      auth,
      dto,
      requestMeta(req),
    );
    setSessionCookie(res, session.token, session.expiresAt);
    return { ok: true };
  }

  @PartialSession()
  @Roles('OWNER', 'SUPPORT')
  @UseGuards(AuthRateLimitGuard)
  @Post('password')
  @HttpCode(200)
  password(
    @Auth() auth: AuthContext,
    @Body() dto: ChangePasswordDto,
    @Req() req: PlatformRequest,
  ) {
    return this.auth.changePassword(
      auth,
      dto.currentPassword,
      dto.newPassword,
      requestMeta(req),
    );
  }

  @PartialSession()
  @Roles('OWNER', 'SUPPORT')
  @Post('2fa/setup')
  @HttpCode(200)
  setup(@Auth() auth: AuthContext) {
    return this.auth.setupTwoFactor(auth);
  }

  @PartialSession()
  @Roles('OWNER', 'SUPPORT')
  @UseGuards(AuthRateLimitGuard)
  @Post('2fa/enable')
  @HttpCode(200)
  async enable(
    @Auth() auth: AuthContext,
    @Body() dto: CodeDto,
    @Req() req: PlatformRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.auth.enableTwoFactor(
      auth,
      dto.code,
      requestMeta(req),
    );
    setSessionCookie(res, result.token, result.expiresAt);
    return { recoveryCodes: result.recoveryCodes };
  }

  @Roles('OWNER', 'SUPPORT')
  @Get('me')
  me(@Auth() auth: AuthContext) {
    return this.auth.me(auth);
  }

  @Roles('OWNER', 'SUPPORT')
  @UseGuards(AuthRateLimitGuard)
  @Post('reauth')
  @HttpCode(200)
  reauth(
    @Auth() auth: AuthContext,
    @Body() dto: CodeDto,
    @Req() req: PlatformRequest,
  ) {
    return this.auth.reauth(auth, dto.code, requestMeta(req));
  }

  @Roles('OWNER', 'SUPPORT')
  @Post('logout')
  @HttpCode(204)
  async logout(
    @Auth() auth: AuthContext,
    @Req() req: PlatformRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.auth.logout(auth, requestMeta(req));
    clearSessionCookie(res);
  }

  @Roles('OWNER', 'SUPPORT')
  @Post('logout-all')
  @HttpCode(204)
  async logoutAll(
    @Auth() auth: AuthContext,
    @Req() req: PlatformRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.auth.logoutAll(auth, requestMeta(req));
    clearSessionCookie(res);
  }
}
