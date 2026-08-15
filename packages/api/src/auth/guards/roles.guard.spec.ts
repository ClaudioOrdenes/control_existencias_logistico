import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RolesGuard } from './roles.guard';
import { RolUsuario } from '@control-existencias/shared';
import { JwtPayload } from '../interfaces';

describe('RolesGuard', () => {
  let guard: RolesGuard;
  let reflector: Reflector;

  beforeEach(() => {
    reflector = new Reflector();
    guard = new RolesGuard(reflector);
  });

  function createMockContext(user: Partial<JwtPayload> | undefined): ExecutionContext {
    return {
      getHandler: () => jest.fn(),
      getClass: () => jest.fn(),
      switchToHttp: () => ({
        getRequest: () => ({ user }),
      }),
    } as unknown as ExecutionContext;
  }

  describe('when no roles are defined on the endpoint', () => {
    it('should allow access (no role restriction)', () => {
      jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(undefined);
      const context = createMockContext({ sub: '1', rol: RolUsuario.VENDEDOR } as JwtPayload);

      expect(guard.canActivate(context)).toBe(true);
    });

    it('should allow access when roles array is empty', () => {
      jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue([]);
      const context = createMockContext({ sub: '1', rol: RolUsuario.VENDEDOR } as JwtPayload);

      expect(guard.canActivate(context)).toBe(true);
    });
  });

  describe('when roles are defined and user has matching role', () => {
    it('should allow BODEGA user to access BODEGA endpoint', () => {
      jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue([RolUsuario.BODEGA]);
      const context = createMockContext({
        sub: 'user-1',
        email: 'bodega@test.cl',
        rol: RolUsuario.BODEGA,
        poolAsignado: 'BODEGA',
        nombre: 'Juan',
        apellido: 'Pérez',
      });

      expect(guard.canActivate(context)).toBe(true);
    });

    it('should allow ESTERILIZACION user to access ESTERILIZACION endpoint', () => {
      jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue([RolUsuario.ESTERILIZACION]);
      const context = createMockContext({
        sub: 'user-2',
        email: 'ester@test.cl',
        rol: RolUsuario.ESTERILIZACION,
        poolAsignado: 'ESTERILIZACION',
        nombre: 'María',
        apellido: 'Soto',
      });

      expect(guard.canActivate(context)).toBe(true);
    });

    it('should allow user when endpoint accepts multiple roles', () => {
      jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue([
        RolUsuario.BODEGA,
        RolUsuario.LOGISTICA,
      ]);
      const context = createMockContext({
        sub: 'user-3',
        email: 'logistica@test.cl',
        rol: RolUsuario.LOGISTICA,
        poolAsignado: 'LOGISTICA',
        nombre: 'Pedro',
        apellido: 'López',
      });

      expect(guard.canActivate(context)).toBe(true);
    });
  });

  describe('when user role does not match required roles', () => {
    it('should deny VENDEDOR user from accessing BODEGA endpoint', () => {
      jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue([RolUsuario.BODEGA]);
      const context = createMockContext({
        sub: 'user-4',
        email: 'vendedor@test.cl',
        rol: RolUsuario.VENDEDOR,
        poolAsignado: 'VENDEDOR',
        nombre: 'Ana',
        apellido: 'García',
      });

      expect(guard.canActivate(context)).toBe(false);
    });

    it('should deny PABELLON user from accessing ESTERILIZACION endpoint', () => {
      jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue([RolUsuario.ESTERILIZACION]);
      const context = createMockContext({
        sub: 'user-5',
        email: 'pabellon@test.cl',
        rol: RolUsuario.PABELLON,
        poolAsignado: 'PABELLON',
        nombre: 'Luis',
        apellido: 'Muñoz',
      });

      expect(guard.canActivate(context)).toBe(false);
    });
  });

  describe('ADMIN role always has access', () => {
    it('should allow ADMIN to access BODEGA endpoint', () => {
      jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue([RolUsuario.BODEGA]);
      const context = createMockContext({
        sub: 'admin-1',
        email: 'admin@test.cl',
        rol: RolUsuario.ADMIN,
        poolAsignado: 'ADMIN',
        nombre: 'Admin',
        apellido: 'Sistema',
      });

      expect(guard.canActivate(context)).toBe(true);
    });

    it('should allow ADMIN to access ESTERILIZACION endpoint', () => {
      jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue([RolUsuario.ESTERILIZACION]);
      const context = createMockContext({
        sub: 'admin-1',
        email: 'admin@test.cl',
        rol: RolUsuario.ADMIN,
        poolAsignado: 'ADMIN',
        nombre: 'Admin',
        apellido: 'Sistema',
      });

      expect(guard.canActivate(context)).toBe(true);
    });

    it('should allow ADMIN to access endpoint restricted to multiple specific roles', () => {
      jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue([
        RolUsuario.VENDEDOR,
        RolUsuario.LOGISTICA,
      ]);
      const context = createMockContext({
        sub: 'admin-1',
        email: 'admin@test.cl',
        rol: RolUsuario.ADMIN,
        poolAsignado: 'ADMIN',
        nombre: 'Admin',
        apellido: 'Sistema',
      });

      expect(guard.canActivate(context)).toBe(true);
    });
  });

  describe('edge cases', () => {
    it('should deny access when user is undefined', () => {
      jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue([RolUsuario.BODEGA]);
      const context = createMockContext(undefined);

      expect(guard.canActivate(context)).toBe(false);
    });

    it('should deny access when user has no rol property', () => {
      jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue([RolUsuario.BODEGA]);
      const context = createMockContext({ sub: 'user-6', email: 'test@test.cl' } as unknown as JwtPayload);

      expect(guard.canActivate(context)).toBe(false);
    });
  });
});
