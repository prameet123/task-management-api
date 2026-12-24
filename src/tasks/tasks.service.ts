import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import type {
  TasksResponse,
  Task,
  TasksResponsePagination,
  TaskSortBy,
} from './tasks.response';

import type { CreateTaskDto, UpdateTaskDto } from './create-task.dto';

import { PrismaService } from '../prisma/prisma.service';
import { Prisma, TaskStatus } from '../generated/prisma/client';
import { AuditAction } from '../generated/prisma/enums';
import { PinoLogger, InjectPinoLogger } from 'nestjs-pino';
import { RedisService } from '../redis/redis.service';
@Injectable()
export class TasksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,

    @InjectPinoLogger(TasksService.name)
    private readonly logger: PinoLogger,
  ) {}

  // GET ALL TASKS
  async getTasks(
    userId: number,
    page: number,
    limit: number,
    status?: TaskStatus,
    sortBy?: TaskSortBy,
    order?: 'asc' | 'desc',
    search?: string,
  ): Promise<TasksResponsePagination<Task[]>> {
    const startTime = Date.now();

    this.logger.debug(
      {
        userId,
        page,
        limit,
        status,
        sortBy,
        order,
        hasSearch: Boolean(search),
      },
      'Fetching tasks',
    );

    const statusFilter = status ? { status } : {};

    const searchFilter: Prisma.TaskWhereInput = search
      ? {
          title: {
            contains: search,
            mode: 'insensitive',
          },
        }
      : {};

    const sortByFil: Prisma.TaskOrderByWithRelationInput = sortBy
      ? { [sortBy]: order ?? 'desc' }
      : { createdAt: 'desc' };

    const [data, totalTasks] = await Promise.all([
      this.prisma.task.findMany({
        where: {
          userId,
          ...statusFilter,
          ...searchFilter,
        },
        skip: (page - 1) * limit,
        take: limit,
        orderBy: sortByFil,
      }),

      this.prisma.task.count({
        where: {
          userId,
          ...statusFilter,
          ...searchFilter,
        },
      }),
    ]);

    const totalPages = Math.ceil(totalTasks / limit);

    this.logger.debug(
      {
        userId,
        page,
        limit,
        totalTasks,
        totalPages,
        returnedTasks: data.length,
        durationMs: Date.now() - startTime,
      },
      'Tasks fetched successfully',
    );

    return {
      success: true,
      data,
      meta: {
        totalTasks,
        currentPage: page,
        limit,
        totalPages,
      },
    };
  }

  // CREATE TASK
  async createTask(
    createTaskDto: CreateTaskDto,
    userId: number,
  ): Promise<TasksResponse<Task>> {
    const startTime = Date.now();

    this.logger.debug({ userId }, 'Task creation initiated');

    const newTask: Task = {
      title: createTaskDto.title,
      status: createTaskDto.status ?? TaskStatus.PENDING,
    };

    const result = await this.prisma.$transaction(async (tx) => {
      const data = await tx.task.create({
        data: {
          title: newTask.title,
          status: newTask.status,
          userId,
        },
      });

      await tx.auditLog.create({
        data: {
          userId,
          taskId: data.id,
          action: AuditAction.TASK_CREATED,
        },
      });

      return {
        success: true,
        data,
      };
    });

    this.logger.info(
      {
        userId,
        taskId: result.data.id,
        action: AuditAction.TASK_CREATED,
        durationMs: Date.now() - startTime,
      },
      'Task created successfully',
    );

    return result;
  }

  // UPDATE TASK
  async updateTask(
    id: number,
    updateTaskDto: UpdateTaskDto,
    userId: number,
    version: number,
  ): Promise<TasksResponse<Task>> {
    const startTime = Date.now();

    this.logger.debug(
      {
        taskId: id,
        userId,
        version,
      },
      'Task update initiated',
    );

    const result = await this.prisma.$transaction(async (tn) => {
      const taskIndex = await tn.task.findFirst({
        where: { id, userId },
      });

      if (!taskIndex) {
        this.logger.debug({ taskId: id, userId }, 'Task not found');

        throw new NotFoundException(`Task with id ${id} not found`);
      }

      if (taskIndex.version !== version) {
        this.logger.warn(
          {
            taskId: id,
            userId,
            requestedVersion: version,
            currentVersion: taskIndex.version,
          },
          'Task version mismatch',
        );

        throw new ConflictException('Version mismatch');
      }

      const updatedTask = await tn.task.updateMany({
        where: {
          id,
          version,
          userId,
        },
        data: {
          title: updateTaskDto.title ?? taskIndex.title,
          status: updateTaskDto.status ?? taskIndex.status,
          version: {
            increment: 1,
          },
        },
      });

      if (updatedTask.count === 0) {
        this.logger.warn(
          {
            taskId: id,
            userId,
            version,
          },
          'Concurrent task modification detected',
        );

        throw new ConflictException('Task was already updated');
      }

      const task = await tn.task.findFirst({
        where: { id, userId },
      });

      if (!task) {
        throw new NotFoundException(
          `Task with id ${id} not found after update`,
        );
      }

      await tn.auditLog.create({
        data: {
          userId,
          taskId: id,
          action: AuditAction.TASK_UPDATED,
        },
      });

      return {
        success: true,
        data: task,
      };
    });
    await this.invalidateTaskCache(userId, id);
    this.logger.info(
      {
        taskId: id,
        userId,
        previousVersion: version,
        newVersion: result.data.version,
        action: AuditAction.TASK_UPDATED,
        durationMs: Date.now() - startTime,
      },
      'Task updated successfully',
    );

    return result;
  }

  // DELETE TASK
  async deleteTask(
    id: number,
    version: number,
    userId: number,
  ): Promise<TasksResponse<null>> {
    const startTime = Date.now();

    this.logger.debug(
      {
        taskId: id,
        userId,
        version,
      },
      'Task deletion initiated',
    );

    const result = await this.prisma.$transaction(async (tn) => {
      const taskIndex = await tn.task.findFirst({
        where: { id, userId },
      });

      if (!taskIndex) {
        this.logger.debug(
          { taskId: id, userId },
          'Task not found for deletion',
        );

        throw new NotFoundException(`Task with id ${id} not found`);
      }

      if (taskIndex.version !== version) {
        this.logger.warn(
          {
            taskId: id,
            userId,
            requestedVersion: version,
            currentVersion: taskIndex.version,
          },
          'Task deletion version mismatch',
        );

        throw new ConflictException('Version mismatch');
      }

      const deletedTask = await tn.task.deleteMany({
        where: {
          id,
          userId,
          version,
        },
      });

      if (deletedTask.count === 0) {
        this.logger.warn(
          {
            taskId: id,
            userId,
            version,
          },
          'Concurrent task modification detected during deletion',
        );

        throw new ConflictException('Task was already deleted');
      }

      await tn.auditLog.create({
        data: {
          userId,
          taskId: null,
          action: AuditAction.TASK_DELETED,
        },
      });

      return {
        success: true,
        data: null,
      };
    });
    await this.invalidateTaskCache(userId, id);
    this.logger.info(
      {
        taskId: id,
        userId,
        version,
        action: AuditAction.TASK_DELETED,
        durationMs: Date.now() - startTime,
      },
      'Task deleted successfully',
    );

    return result;
  }

  // GET TASK BY ID
  async getTaskById(id: number, userId: number): Promise<TasksResponse<Task>> {
    const startTime = Date.now();

    const cacheKey = this.getTaskCacheKey(userId, id);

    this.logger.debug(
      {
        taskId: id,
        userId,
      },
      'Fetching task by ID',
    );

    // 1. Check Redis cache
    const cachedTask = await this.redis.get<Task>(cacheKey);

    if (cachedTask !== null) {
      this.logger.debug(
        {
          taskId: id,
          userId,
          durationMs: Date.now() - startTime,
        },
        'Task cache HIT',
      );

      return {
        success: true,
        data: cachedTask,
      };
    }

    this.logger.debug(
      {
        taskId: id,
        userId,
      },
      'Task cache MISS',
    );

    // 2. Fetch from PostgreSQL
    const task = await this.prisma.task.findFirst({
      where: { id, userId },
    });

    if (!task) {
      this.logger.debug(
        {
          taskId: id,
          userId,
        },
        'Task not found',
      );

      throw new NotFoundException(`Task with id ${id} not found`);
    }

    // 3. Populate Redis cache
    await this.redis.set(cacheKey, task);

    this.logger.debug(
      {
        taskId: id,
        userId,
        durationMs: Date.now() - startTime,
      },
      'Task fetched successfully',
    );

    // 4. Return response
    return {
      success: true,
      data: task,
    };
  }
  private async invalidateTaskCache(
    userId: number,
    taskId: number,
  ): Promise<void> {
    const cacheKey = this.getTaskCacheKey(userId, taskId);

    const success = await this.redis.del(cacheKey);

    if (success) {
      this.logger.debug(
        {
          userId,
          taskId,
        },
        'Task cache invalidated',
      );
    } else {
      this.logger.warn(
        {
          userId,
          taskId,
        },
        'Task cache invalidation failed',
      );
    }
  }
  private getTaskCacheKey(userId: number, taskId: number): string {
    return `tasks:user:${userId}:task:${taskId}`;
  }
  private getTaskVersionKey(userId: number, taskId: number): string {
    return `${this.getTaskCacheKey(userId, taskId)}:version`;
  }
}
