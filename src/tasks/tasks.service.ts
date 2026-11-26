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
@Injectable()
export class TasksService {
  constructor(private readonly prisma: PrismaService) {}
  async getTasks(
    userId: number,
    page: number,
    limit: number,
    status?: TaskStatus,
    sortBy?: TaskSortBy,
    order?: 'asc' | 'desc',
    search?: string,
  ): Promise<TasksResponsePagination<Task[]>> {
    const statusFilter = status ? { status: status } : {};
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
        where: { userId, ...statusFilter, ...searchFilter },
        skip: (page - 1) * limit,
        take: limit,
        orderBy: sortByFil,
      }),

      this.prisma.task.count({
        where: { userId, ...statusFilter, ...searchFilter },
      }),
    ]);
    const totalPages = Math.ceil(totalTasks / limit);
    return {
      success: true,
      data: data,
      meta: {
        totalTasks: totalTasks,
        currentPage: page,
        limit: limit,
        totalPages: totalPages,
      },
    };
  }
  async createTask(
    createTaskDto: CreateTaskDto,
    userId: number,
  ): Promise<TasksResponse<Task>> {
    const newTask: Task = {
      title: createTaskDto.title,
      status: createTaskDto.status ?? TaskStatus.PENDING,
    };
    return this.prisma.$transaction(async (tx) => {
      const data = await tx.task.create({
        data: {
          title: newTask.title,
          status: newTask.status,
          userId: userId,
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
        data: data,
      };
    });
  }
  async updateTask(
    id: number,
    updateTaskDto: UpdateTaskDto,
    userId: number,
    version: number,
  ): Promise<TasksResponse<Task>> {
    return this.prisma.$transaction(async (tn) => {
      const taskIndex = await tn.task.findFirst({
        where: { id, userId },
      });
      if (!taskIndex) {
        throw new NotFoundException(`Task with id ${id} not found`);
      }
      if (taskIndex.version !== version) {
        throw new ConflictException('Version mismatch');
      }
      const updatedTask = await tn.task.updateMany({
        where: { id, version: version, userId },
        data: {
          title: updateTaskDto.title ?? taskIndex.title,
          status: updateTaskDto.status ?? taskIndex.status,
          version: {
            increment: 1,
          },
        },
      });
      if (updatedTask.count === 0) {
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
  }
  async deleteTask(
    id: number,
    version: number,
    userId: number,
  ): Promise<TasksResponse<null>> {
    return this.prisma.$transaction(async (tn) => {
      const taskIndex = await tn.task.findFirst({
        where: { id, userId },
      });
      if (!taskIndex) {
        throw new NotFoundException(`Task with id ${id} not found`);
      }
      if (taskIndex.version !== version) {
        throw new ConflictException('Version mismatch');
      }
      const deletedTask = await tn.task.deleteMany({
        where: { id, userId, version },
      });
      if (deletedTask.count === 0) {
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
  }
  async getTaskById(id: number, userId: number): Promise<TasksResponse<Task>> {
    const task = await this.prisma.task.findFirst({
      where: { id, userId },
    });
    if (!task) {
      throw new NotFoundException(`Task with id ${id} not found`);
    }
    return {
      success: true,
      data: task,
    };
  }
}
