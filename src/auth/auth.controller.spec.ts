import { Test, TestingModule } from '@nestjs/testing';
import { ValidationPipe, BadRequestException } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import type { AuthenticatedRequest } from './types/authenticated-request';
import { GUARDS_METADATA } from '@nestjs/common/constants';

const validationPipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
});

describe('AuthController', () => {
  let controller: AuthController;

  const mockAuthService = {
    register: jest.fn(),
    login: jest.fn(),
    refresh: jest.fn(),
    logout: jest.fn(),
    logoutAll: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [{ provide: AuthService, useValue: mockAuthService }],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: jest.fn().mockReturnValue(true) })
      .compile();

    controller = module.get<AuthController>(AuthController);
  });

  describe('register', () => {
    it('should return the created user from AuthService', async () => {
      const dto: RegisterDto = {
        email: 'new@example.com',
        password: 'Password@123',
      };
      const created = { id: 1, email: dto.email, role: 'USER' };
      mockAuthService.register.mockResolvedValue(created);

      await expect(controller.register(dto)).resolves.toEqual(created);
      expect(mockAuthService.register).toHaveBeenCalledWith(dto);
    });

    it('should reject invalid register payloads', async () => {
      await expect(
        validationPipe.transform(
          { email: 'not-an-email', password: 'short' },
          { type: 'body', metatype: RegisterDto },
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('login', () => {
    it('should return tokens and user from AuthService', async () => {
      const dto: LoginDto = {
        email: 'test@example.com',
        password: 'Password@123',
      };
      const tokens = {
        user: { id: 1, email: dto.email },
        accessToken: 'a',
        refreshToken: 'r',
      };
      mockAuthService.login.mockResolvedValue(tokens);

      await expect(controller.login(dto)).resolves.toEqual(tokens);
      expect(mockAuthService.login).toHaveBeenCalledWith(dto);
    });

    it('should reject invalid login payloads', async () => {
      await expect(
        validationPipe.transform(
          { email: '', password: '' },
          { type: 'body', metatype: LoginDto },
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('refresh', () => {
    it('should pass the refresh token through to AuthService', async () => {
      const dto: RefreshTokenDto = { refreshToken: 'refresh-abc' };
      const rotated = { accessToken: 'new-a', refreshToken: 'new-r' };
      mockAuthService.refresh.mockResolvedValue(rotated);

      await expect(controller.refresh(dto)).resolves.toEqual(rotated);
      expect(mockAuthService.refresh).toHaveBeenCalledWith('refresh-abc');
    });

    it('should reject a missing refresh token', async () => {
      await expect(
        validationPipe.transform(
          {},
          { type: 'body', metatype: RefreshTokenDto },
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('logout', () => {
    it('should revoke the session for the given refresh token', async () => {
      const dto: RefreshTokenDto = { refreshToken: 'refresh-abc' };
      mockAuthService.logout.mockResolvedValue({
        message: 'Logged out successfully',
      });

      await expect(controller.logout(dto)).resolves.toEqual({
        message: 'Logged out successfully',
      });
      expect(mockAuthService.logout).toHaveBeenCalledWith('refresh-abc');
    });
  });

  describe('logoutAll', () => {
    it('should revoke all sessions for the authenticated user', async () => {
      mockAuthService.logoutAll.mockResolvedValue({
        message: 'Logged out from all devices successfully',
        revokedSessions: 2,
      });
      const req = { user: { userId: 7 } } as AuthenticatedRequest;

      await expect(controller.logoutAll(req)).resolves.toEqual({
        message: 'Logged out from all devices successfully',
        revokedSessions: 2,
      });
      expect(mockAuthService.logoutAll).toHaveBeenCalledWith(7);
    });

    it('should require JwtAuthGuard on logout-all', () => {
      const guards = Reflect.getMetadata(
        GUARDS_METADATA,
        AuthController.prototype.logoutAll,
      ) as unknown[];

      expect(guards).toContain(JwtAuthGuard);
    });
  });
});
