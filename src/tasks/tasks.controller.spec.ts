import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  ValidationPipe,
} from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { TasksController } from './tasks.controller';
import { TasksService } from './tasks.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { PaginationDto } from './dto/pagination.dto';
import { CreateTaskDto, UpdateTaskDto } from './create-task.dto';
import { TaskStatus } from '../generated/prisma/client';
import { Role } from '../generated/prisma/enums';
import { TaskSortBy } from './tasks.response';
import type { AuthenticatedRequest } from '../auth/types/authenticated-request';

const validationPipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
});

describe('TasksController', () => {
  let controller: TasksController;

  const mockTasksService = {
    getTasks: jest.fn(),
    createTask: jest.fn(),
    updateTask: jest.fn(),
    deleteTask: jest.fn(),
    getTaskById: jest.fn(),
  };

  const userReq = {
    user: { userId: 5, email: 'user@example.com', role: Role.USER },
  } as AuthenticatedRequest;

  const adminReq = {
    user: { userId: 9, email: 'admin@example.com', role: Role.ADMIN },
  } as AuthenticatedRequest;

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      controllers: [TasksController],
      providers: [{ provide: TasksService, useValue: mockTasksService }],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: jest.fn().mockReturnValue(true) })
      .overrideGuard(RolesGuard)
      .useValue({ canActivate: jest.fn().mockReturnValue(true) })
      .compile();

    controller = module.get<TasksController>(TasksController);
  });

  it('should require JwtAuthGuard on the controller', () => {
    const guards = Reflect.getMetadata(GUARDS_METADATA, TasksController);

    expect(guards).toContain(JwtAuthGuard);
  });

  describe('getTasks', () => {
    it('should pass the authenticated user and query filters to the service', async () => {
      const pagination: PaginationDto = {
        page: 2,
        limit: 5,
        status: TaskStatus.PENDING,
        sortBy: TaskSortBy.TITLE,
        order: 'asc',
        search: 'fix',
      };
      const page = {
        success: true,
        data: [],
        meta: { totalTasks: 0, currentPage: 2, limit: 5, totalPages: 0 },
      };
      mockTasksService.getTasks.mockResolvedValue(page);

      await expect(controller.getTasks(pagination, userReq)).resolves.toEqual(
        page,
      );
      expect(mockTasksService.getTasks).toHaveBeenCalledWith(
        5,
        2,
        5,
        TaskStatus.PENDING,
        TaskSortBy.TITLE,
        'asc',
        'fix',
      );
    });

    it('should reject invalid pagination query values', async () => {
      await expect(
        validationPipe.transform(
          { page: 0, limit: -1 },
          { type: 'query', metatype: PaginationDto },
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('createTask', () => {
    it('should create a task for the authenticated user', async () => {
      const dto: CreateTaskDto = {
        title: 'Ship feature',
        status: TaskStatus.PENDING,
      };
      const created = { success: true, data: dto };
      mockTasksService.createTask.mockResolvedValue(created);

      await expect(controller.createTask(dto, userReq)).resolves.toEqual(
        created,
      );
      expect(mockTasksService.createTask).toHaveBeenCalledWith(dto, 5);
    });

    it('should reject a create payload without a title', async () => {
      await expect(
        validationPipe.transform(
          { status: TaskStatus.PENDING },
          { type: 'body', metatype: CreateTaskDto },
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('updateTask', () => {
    it('should update using route params, body, and the caller userId', async () => {
      const dto: UpdateTaskDto = { title: 'Renamed', status: TaskStatus.PENDING };
      const updated = { success: true, data: { title: 'Renamed', status: TaskStatus.PENDING } };
      mockTasksService.updateTask.mockResolvedValue(updated);

      await expect(
        controller.updateTask(10, 2, dto, userReq),
      ).resolves.toEqual(updated);
      expect(mockTasksService.updateTask).toHaveBeenCalledWith(10, dto, 5, 2);
    });
  });

  describe('deleteTask', () => {
    it('should delete using the authenticated user id', async () => {
      mockTasksService.deleteTask.mockResolvedValue({
        success: true,
        data: null,
      });

      await expect(controller.deleteTask(10, 1, adminReq)).resolves.toEqual({
        success: true,
        data: null,
      });
      expect(mockTasksService.deleteTask).toHaveBeenCalledWith(10, 1, 9);
    });

    it('should require RolesGuard on delete', () => {
      const guards = Reflect.getMetadata(
        GUARDS_METADATA,
        TasksController.prototype.deleteTask,
      ) as unknown[];

      expect(guards).toContain(RolesGuard);
    });
  });

  describe('getTaskById', () => {
    it('should fetch only the caller-owned task', async () => {
      const found = { success: true, data: { title: 'Owned' } };
      mockTasksService.getTaskById.mockResolvedValue(found);

      await expect(controller.getTaskById(10, userReq)).resolves.toEqual(found);
      expect(mockTasksService.getTaskById).toHaveBeenCalledWith(10, 5);
    });
  });

  describe('getAllTasks', () => {
    it('should return the admin-only placeholder', () => {
      expect(controller.getAllTasks()).toBe('this is admin');
    });

    it('should require RolesGuard on the admin route', () => {
      const guards = Reflect.getMetadata(
        GUARDS_METADATA,
        TasksController.prototype.getAllTasks,
      ) as unknown[];

      expect(guards).toContain(RolesGuard);
    });
  });
});
