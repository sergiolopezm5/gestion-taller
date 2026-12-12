import {
  Body,
  Controller,
  Post,
  UseGuards,
} from '@nestjs/common';
import { createValidationPipe } from '../common/pipes/validation.pipe';
import { AuthService } from './auth.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { PublicSignupGuard } from './public-signup.guard';

const pipe = createValidationPipe();

@Controller('auth')
export class AuthController {
  constructor(private authService: AuthService) {}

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
  login(@Body(pipe) dto: LoginDto) {
    return this.authService.login(dto.email, dto.password);
  }
}
