import { Test, TestingModule } from '@nestjs/testing';
import { UsersController } from './users.controller';
import { PATH_METADATA, METHOD_METADATA } from '@nestjs/common/constants';

describe('UsersController', () => {
  let controller: UsersController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [UsersController],
    }).compile();

    controller = module.get<UsersController>(UsersController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('should be mounted at /users with no route handlers', () => {
    expect(Reflect.getMetadata(PATH_METADATA, UsersController)).toBe('users');

    const handlerNames = Object.getOwnPropertyNames(
      UsersController.prototype,
    ).filter((name) => name !== 'constructor');

    for (const name of handlerNames) {
      expect(
        Reflect.getMetadata(
          METHOD_METADATA,
          UsersController.prototype[name as keyof UsersController],
        ),
      ).toBeUndefined();
    }
  });
});
