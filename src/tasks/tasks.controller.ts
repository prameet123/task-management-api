import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { TasksService } from './tasks.service';
import { CreateTaskDto, UpdateTaskDto } from './create-task.dto';
import type { TasksResponse, Task } from './tasks.response';
//import { AuthGuard } from '../common/guards/auth.gaurds';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { FastifyRequest } from 'fastify';
import type { AuthenticatedRequest } from '../auth/types/authenticated-request';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '../generated/prisma/enums';
import { RolesGuard } from '../auth/guards/roles.guard';
import { PaginationDto } from './dto/pagination.dto';

@UseGuards(JwtAuthGuard)
@Controller('tasks')
export class TasksController {
  constructor(private readonly tasksService: TasksService) {}
  @Get()
  getTasks(
    @Query() paginationDto: PaginationDto,
    @Req() req: AuthenticatedRequest,
  ): Promise<TasksResponse<Task[]>> {
    const user = req.user;
    const { page, limit, status, sortBy, order, search } = paginationDto;

    return this.tasksService.getTasks(user.userId, page, limit, status, sortBy, order, search);
  }
  @Post()
  createTask(
    @Body() createTaskDto: CreateTaskDto,
    @Req() req: AuthenticatedRequest,
  ): Promise<TasksResponse<Task>> {
    const user = req.user;
    return this.tasksService.createTask(createTaskDto, user.userId);
  }
  @Patch(':id/:version')
  updateTask(
    @Param('id', ParseIntPipe) id: number,
    @Param('version', ParseIntPipe) version: number,
    @Body() updateTaskDto: UpdateTaskDto,
    @Req() req: AuthenticatedRequest,
  ): Promise<TasksResponse<Task>> {
    const user = req.user;
    return this.tasksService.updateTask(
      id,
      updateTaskDto,
      user.userId,
      version,
    );
  }
  @Delete(':id/:version')
  @Roles(Role.ADMIN)
  @UseGuards(RolesGuard)
  deleteTask(
    @Param('id', ParseIntPipe) id: number,
    @Param('version', ParseIntPipe) version: number,
    @Req() req: AuthenticatedRequest,
  ): Promise<TasksResponse<null>> {
    const user = req.user;
    return this.tasksService.deleteTask(id, version, user.userId);
  }
  @Get(':id')
  getTaskById(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: AuthenticatedRequest,
  ): Promise<TasksResponse<Task>> {
    const user = req.user;
    return this.tasksService.getTaskById(id, user.userId);
  }
  @Get('admin')
  @Roles(Role.ADMIN)
  @UseGuards(RolesGuard)
  getAllTasks() {
    return 'this is admin';
  }
}
