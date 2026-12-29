import { Test, TestingModule } from '@nestjs/testing';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { TasksService } from './tasks.service';
import { PrismaService } from '../prisma/prisma.service';
import { TaskStatus } from '../generated/prisma/client';
import { AuditAction } from '../generated/prisma/enums';
import { RedisService } from '../redis/redis.service';
import { getLoggerToken } from 'nestjs-pino';
import { TaskSortBy } from './tasks.response';

describe('TasksService', () => {
  let service: TasksService;

  const mockPrismaService = {
    task: {
      findMany: jest.fn(),
      count: jest.fn(),
      findFirst: jest.fn(),
    },
    $transaction: jest.fn(),
  };

  const mockRedisService = {
    get: jest.fn(),
    set: jest.fn(),
    del: jest.fn(),
  };

  const mockLogger = {
    debug: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
  };

  const cacheKey = 'tasks:user:1:task:10';

  const ownedTask = {
    id: 10,
    userId: 1,
    title: 'Write tests',
    status: TaskStatus.PENDING,
    version: 1,
    createdAt: new Date('2026-01-01'),
    updatedAt: new Date('2026-01-01'),
  };

  const createTx = (overrides?: {
    findFirst?: jest.Mock;
    create?: jest.Mock;
    updateMany?: jest.Mock;
    deleteMany?: jest.Mock;
    auditCreate?: jest.Mock;
  }) => {
    const tx = {
      task: {
        findFirst: overrides?.findFirst ?? jest.fn(),
        create: overrides?.create ?? jest.fn(),
        updateMany: overrides?.updateMany ?? jest.fn(),
        deleteMany: overrides?.deleteMany ?? jest.fn(),
      },
      auditLog: {
        create: overrides?.auditCreate ?? jest.fn().mockResolvedValue({}),
      },
    };
    mockPrismaService.$transaction.mockImplementation(async (cb) => cb(tx));
    return tx;
  };

  beforeEach(async () => {
    jest.resetAllMocks();
    mockRedisService.get.mockResolvedValue(null);
    mockRedisService.set.mockResolvedValue(true);
    mockRedisService.del.mockResolvedValue(true);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TasksService,
        { provide: PrismaService, useValue: mockPrismaService },
        { provide: RedisService, useValue: mockRedisService },
        { provide: getLoggerToken(TasksService.name), useValue: mockLogger },
      ],
    }).compile();

    service = module.get<TasksService>(TasksService);
  });

  describe('getTasks', () => {
    it('should return paginated tasks for the authenticated user', async () => {
      mockPrismaService.task.findMany.mockResolvedValue([ownedTask]);
      mockPrismaService.task.count.mockResolvedValue(11);

      const result = await service.getTasks(1, 2, 10);

      expect(result.success).toBe(true);
      expect(result.data).toEqual([ownedTask]);
      expect(result.meta).toEqual({
        totalTasks: 11,
        currentPage: 2,
        limit: 10,
        totalPages: 2,
      });
      expect(mockPrismaService.task.findMany).toHaveBeenCalledWith({
        where: { userId: 1 },
        skip: 10,
        take: 10,
        orderBy: { createdAt: 'desc' },
      });
      expect(mockPrismaService.task.count).toHaveBeenCalledWith({
        where: { userId: 1 },
      });
    });

    it('should filter by status and case-insensitive title search', async () => {
      mockPrismaService.task.findMany.mockResolvedValue([]);
      mockPrismaService.task.count.mockResolvedValue(0);

      await service.getTasks(
        1,
        1,
        5,
        TaskStatus.COMPLETED,
        undefined,
        undefined,
        'docs',
      );

      const expectedWhere = {
        userId: 1,
        status: TaskStatus.COMPLETED,
        title: { contains: 'docs', mode: 'insensitive' },
      };
      expect(mockPrismaService.task.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expectedWhere,
          skip: 0,
          take: 5,
        }),
      );
      expect(mockPrismaService.task.count).toHaveBeenCalledWith({
        where: expectedWhere,
      });
    });

    it('should sort by the requested field and order', async () => {
      mockPrismaService.task.findMany.mockResolvedValue([]);
      mockPrismaService.task.count.mockResolvedValue(0);

      await service.getTasks(1, 1, 10, undefined, TaskSortBy.TITLE, 'asc');

      expect(mockPrismaService.task.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          orderBy: { title: 'asc' },
        }),
      );
    });

    it('should default sort order to desc when sortBy is set without order', async () => {
      mockPrismaService.task.findMany.mockResolvedValue([]);
      mockPrismaService.task.count.mockResolvedValue(0);

      await service.getTasks(1, 1, 10, undefined, TaskSortBy.UPDATED_AT);

      expect(mockPrismaService.task.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          orderBy: { updatedAt: 'desc' },
        }),
      );
    });

    it('should return zero total pages when the user has no tasks', async () => {
      mockPrismaService.task.findMany.mockResolvedValue([]);
      mockPrismaService.task.count.mockResolvedValue(0);

      const result = await service.getTasks(1, 1, 10);

      expect(result.data).toEqual([]);
      expect(result.meta.totalPages).toBe(0);
    });

    it('should propagate database errors', async () => {
      mockPrismaService.task.findMany.mockRejectedValue(
        new Error('query failed'),
      );
      mockPrismaService.task.count.mockResolvedValue(0);

      await expect(service.getTasks(1, 1, 10)).rejects.toThrow('query failed');
    });
  });

  describe('createTask', () => {
    it('should create a task and write a TASK_CREATED audit log', async () => {
      const created = { ...ownedTask, id: 3, title: 'New task' };
      const tx = createTx({
        create: jest.fn().mockResolvedValue(created),
      });

      const result = await service.createTask(
        { title: 'New task', status: TaskStatus.IN_PROGRESS },
        1,
      );

      expect(result).toEqual({ success: true, data: created });
      expect(tx.task.create).toHaveBeenCalledWith({
        data: {
          title: 'New task',
          status: TaskStatus.IN_PROGRESS,
          userId: 1,
        },
      });
      expect(tx.auditLog.create).toHaveBeenCalledWith({
        data: {
          userId: 1,
          taskId: 3,
          action: AuditAction.TASK_CREATED,
        },
      });
    });

    it('should default status to PENDING when omitted', async () => {
      const created = { ...ownedTask, status: TaskStatus.PENDING };
      const tx = createTx({
        create: jest.fn().mockResolvedValue(created),
      });

      await service.createTask({ title: 'Untitled' } as never, 1);

      expect(tx.task.create).toHaveBeenCalledWith({
        data: {
          title: 'Untitled',
          status: TaskStatus.PENDING,
          userId: 1,
        },
      });
    });
  });

  describe('updateTask', () => {
    it('should update an owned task, bump version, and audit', async () => {
      const updated = {
        ...ownedTask,
        title: 'Updated',
        status: TaskStatus.COMPLETED,
        version: 2,
      };
      const tx = createTx({
        findFirst: jest
          .fn()
          .mockResolvedValueOnce(ownedTask)
          .mockResolvedValueOnce(updated),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      });

      const result = await service.updateTask(
        10,
        { title: 'Updated', status: TaskStatus.COMPLETED },
        1,
        1,
      );

      expect(result).toEqual({ success: true, data: updated });
      expect(mockRedisService.del).toHaveBeenCalledWith(cacheKey);
      expect(tx.task.findFirst).toHaveBeenNthCalledWith(1, {
        where: { id: 10, userId: 1 },
      });
      expect(tx.task.updateMany).toHaveBeenCalledWith({
        where: { id: 10, version: 1, userId: 1 },
        data: {
          title: 'Updated',
          status: TaskStatus.COMPLETED,
          version: { increment: 1 },
        },
      });
      expect(tx.auditLog.create).toHaveBeenCalledWith({
        data: {
          userId: 1,
          taskId: 10,
          action: AuditAction.TASK_UPDATED,
        },
      });
    });

    it('should keep existing title and status when the patch omits them', async () => {
      const tx = createTx({
        findFirst: jest
          .fn()
          .mockResolvedValueOnce(ownedTask)
          .mockResolvedValueOnce(ownedTask),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      });

      await service.updateTask(10, {}, 1, 1);

      expect(tx.task.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            title: ownedTask.title,
            status: ownedTask.status,
          }),
        }),
      );
    });

    it('should throw NotFoundException when the task is missing or not owned', async () => {
      createTx({
        findFirst: jest.fn().mockResolvedValue(null),
      });

      await expect(
        service.updateTask(10, { title: 'x' }, 1, 1),
      ).rejects.toBeInstanceOf(NotFoundException);
      await expect(service.updateTask(10, { title: 'x' }, 1, 1)).rejects.toThrow(
        'Task with id 10 not found',
      );
    });

    it('should throw ConflictException on version mismatch', async () => {
      createTx({
        findFirst: jest.fn().mockResolvedValue({ ...ownedTask, version: 4 }),
      });

      await expect(
        service.updateTask(10, { title: 'x' }, 1, 1),
      ).rejects.toBeInstanceOf(ConflictException);
      await expect(service.updateTask(10, { title: 'x' }, 1, 1)).rejects.toThrow(
        'Version mismatch',
      );
    });

    it('should throw when a concurrent update wins the race', async () => {
      createTx({
        findFirst: jest.fn().mockResolvedValue(ownedTask),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      });

      await expect(
        service.updateTask(10, { title: 'x' }, 1, 1),
      ).rejects.toThrow('Task was already updated');
      expect(mockRedisService.del).not.toHaveBeenCalled();
    });

    it('should throw when the task disappears after a successful update', async () => {
      createTx({
        findFirst: jest
          .fn()
          .mockResolvedValueOnce(ownedTask)
          .mockResolvedValueOnce(null),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      });

      await expect(
        service.updateTask(10, { title: 'x' }, 1, 1),
      ).rejects.toThrow('Task with id 10 not found after update');
    });
  });

  describe('deleteTask', () => {
    it('should return success and warn when cache invalidation returns false', async () => {
      createTx({
        findFirst: jest.fn().mockResolvedValue(ownedTask),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      });
      mockRedisService.del.mockResolvedValue(false);

      await expect(service.deleteTask(10, 1, 1)).resolves.toEqual({
        success: true,
        data: null,
      });
      expect(mockLogger.warn).toHaveBeenCalledWith(
        { taskId: 10, userId: 1 },
        'Task cache invalidation failed',
      );
    });

    it('should delete an owned matching version and audit with null taskId', async () => {
      const tx = createTx({
        findFirst: jest.fn().mockResolvedValue(ownedTask),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      });

      const result = await service.deleteTask(10, 1, 1);

      expect(result).toEqual({ success: true, data: null });
      expect(mockRedisService.del).toHaveBeenCalledWith(cacheKey);
      expect(tx.task.deleteMany).toHaveBeenCalledWith({
        where: { id: 10, userId: 1, version: 1 },
      });
      expect(tx.auditLog.create).toHaveBeenCalledWith({
        data: {
          userId: 1,
          taskId: null,
          action: AuditAction.TASK_DELETED,
        },
      });
    });

    it('should throw NotFoundException when the task is missing or not owned', async () => {
      createTx({
        findFirst: jest.fn().mockResolvedValue(null),
      });

      await expect(service.deleteTask(10, 1, 1)).rejects.toThrow(
        'Task with id 10 not found',
      );
    });

    it('should throw ConflictException on version mismatch', async () => {
      createTx({
        findFirst: jest.fn().mockResolvedValue({ ...ownedTask, version: 2 }),
      });

      await expect(service.deleteTask(10, 1, 1)).rejects.toThrow(
        'Version mismatch',
      );
    });

    it('should throw when a concurrent delete wins the race', async () => {
      createTx({
        findFirst: jest.fn().mockResolvedValue(ownedTask),
        deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      });

      await expect(service.deleteTask(10, 1, 1)).rejects.toThrow(
        'Task was already deleted',
      );
      expect(mockRedisService.del).not.toHaveBeenCalled();
    });
  });

  describe('getTaskById', () => {
    it('should return a cached task without querying PostgreSQL', async () => {
      mockRedisService.get.mockResolvedValue(ownedTask);

      const result = await service.getTaskById(10, 1);

      expect(result).toEqual({ success: true, data: ownedTask });
      expect(mockRedisService.get).toHaveBeenCalledWith(cacheKey);
      expect(mockPrismaService.task.findFirst).not.toHaveBeenCalled();
      expect(mockRedisService.set).not.toHaveBeenCalled();
    });

    it('should isolate cache keys by authenticated user', async () => {
      mockPrismaService.task.findFirst.mockResolvedValue(null);

      await expect(service.getTaskById(10, 2)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(mockRedisService.get).toHaveBeenCalledWith('tasks:user:2:task:10');
      expect(mockPrismaService.task.findFirst).toHaveBeenCalledWith({
        where: { id: 10, userId: 2 },
      });
      expect(mockRedisService.set).not.toHaveBeenCalled();
    });

    it('should return an owned task on a cache miss and populate Redis', async () => {
      mockPrismaService.task.findFirst.mockResolvedValue(ownedTask);

      const result = await service.getTaskById(10, 1);

      expect(result).toEqual({ success: true, data: ownedTask });
      expect(mockRedisService.get).toHaveBeenCalledWith(cacheKey);
      expect(mockRedisService.set).toHaveBeenCalledWith(cacheKey, ownedTask);
      expect(mockPrismaService.task.findFirst).toHaveBeenCalledWith({
        where: { id: 10, userId: 1 },
      });
    });

    it('should throw NotFoundException when the task is missing or owned by someone else', async () => {
      mockPrismaService.task.findFirst.mockResolvedValue(null);

      await expect(service.getTaskById(10, 1)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      await expect(service.getTaskById(10, 1)).rejects.toThrow(
        'Task with id 10 not found',
      );
    });
  });
});
