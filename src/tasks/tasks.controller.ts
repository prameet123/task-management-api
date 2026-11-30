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

import {
  ApiOperation,
  ApiTags,
  ApiBearerAuth,
  ApiOkResponse,
  ApiCreatedResponse,
  ApiParam,
  ApiBadRequestResponse,
  ApiUnauthorizedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiConflictResponse,
  ApiInternalServerErrorResponse,
} from '@nestjs/swagger';

import { TasksService } from './tasks.service';
import { CreateTaskDto, UpdateTaskDto } from './create-task.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { AuthenticatedRequest } from '../auth/types/authenticated-request';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '../generated/prisma/enums';
import { RolesGuard } from '../auth/guards/roles.guard';
import { PaginationDto } from './dto/pagination.dto';

import {
  TaskResponseDto,
  TasksListResponseDto,
  DeleteTaskResponseDto,
} from './dto/tasks-response.dto';

@ApiTags('Tasks')
@ApiBearerAuth()
@ApiUnauthorizedResponse({
  description: 'Invalid, expired or revoked access token',
})
@ApiInternalServerErrorResponse({
  description: 'Internal server error',
})
@UseGuards(JwtAuthGuard)
@Controller('tasks')
export class TasksController {
  constructor(
    private readonly tasksService: TasksService,
  ) {}

  // Get tasks
  @Get()
  @ApiOperation({ summary: 'Get all user tasks' })
  @ApiOkResponse({ type: TasksListResponseDto })
  @ApiBadRequestResponse({
    description: 'Invalid pagination or filter parameters',
  })
  getTasks(
    @Query() paginationDto: PaginationDto,
    @Req() req: AuthenticatedRequest,
  ): Promise<TasksListResponseDto> {
    const user = req.user;

    const {
      page,
      limit,
      status,
      sortBy,
      order,
      search,
    } = paginationDto;

    return this.tasksService.getTasks(
      user.userId,
      page,
      limit,
      status,
      sortBy,
      order,
      search,
    );
  }

  // Create task
  @Post()
  @ApiOperation({ summary: 'Create a new task' })
  @ApiCreatedResponse({ type: TaskResponseDto })
  @ApiBadRequestResponse({
    description: 'Invalid task data',
  })
  createTask(
    @Body() createTaskDto: CreateTaskDto,
    @Req() req: AuthenticatedRequest,
  ): Promise<TaskResponseDto> {
    const user = req.user;

    return this.tasksService.createTask(
      createTaskDto,
      user.userId,
    );
  }

  // Update task
  @Patch(':id/:version')
  @ApiOperation({ summary: 'Update a task' })
  @ApiOkResponse({ type: TaskResponseDto })
  @ApiParam({
    name: 'id',
    type: Number,
    description: 'Task ID',
    example: 1,
  })
  @ApiParam({
    name: 'version',
    type: Number,
    description: 'Current task version for optimistic locking',
    example: 1,
  })
  @ApiBadRequestResponse({
    description: 'Invalid task data, ID or version',
  })
  @ApiNotFoundResponse({
    description: 'Task not found',
  })
  @ApiConflictResponse({
    description: 'Task version conflict',
  })
  updateTask(
    @Param('id', ParseIntPipe) id: number,
    @Param('version', ParseIntPipe) version: number,
    @Body() updateTaskDto: UpdateTaskDto,
    @Req() req: AuthenticatedRequest,
  ): Promise<TaskResponseDto> {
    const user = req.user;

    return this.tasksService.updateTask(
      id,
      updateTaskDto,
      user.userId,
      version,
    );
  }

  // Delete task
  @Delete(':id/:version')
  @Roles(Role.ADMIN)
  @UseGuards(RolesGuard)
  @ApiOperation({ summary: 'Delete a task' })
  @ApiOkResponse({ type: DeleteTaskResponseDto })
  @ApiParam({
    name: 'id',
    type: Number,
    example: 1,
  })
  @ApiParam({
    name: 'version',
    type: Number,
    example: 1,
  })
  @ApiBadRequestResponse({
    description: 'Invalid task ID or version',
  })
  @ApiForbiddenResponse({
    description: 'Admin role required',
  })
  @ApiNotFoundResponse({
    description: 'Task not found',
  })
  @ApiConflictResponse({
    description: 'Task version conflict',
  })
  deleteTask(
    @Param('id', ParseIntPipe) id: number,
    @Param('version', ParseIntPipe) version: number,
    @Req() req: AuthenticatedRequest,
  ): Promise<DeleteTaskResponseDto> {
    const user = req.user;

    return this.tasksService.deleteTask(
      id,
      version,
      user.userId,
    );
  }

  // Admin tasks
  @Get('admin')
  @Roles(Role.ADMIN)
  @UseGuards(RolesGuard)
  @ApiOperation({
    summary: 'Get current admin user tasks',
  })
  @ApiOkResponse({ type: TasksListResponseDto })
  @ApiForbiddenResponse({
    description: 'Admin role required',
  })
  @ApiBadRequestResponse({
    description: 'Invalid pagination or filter parameters',
  })
  getAllTasks(
    @Query() paginationDto: PaginationDto,
    @Req() req: AuthenticatedRequest,
  ): Promise<TasksListResponseDto> {
    const user = req.user;

    const {
      page,
      limit,
      status,
      sortBy,
      order,
      search,
    } = paginationDto;

    return this.tasksService.getTasks(
      user.userId,
      page,
      limit,
      status,
      sortBy,
      order,
      search,
    );
  }

  // Get task by ID
  @Get(':id')
  @ApiOperation({ summary: 'Get a task by ID' })
  @ApiOkResponse({ type: TaskResponseDto })
  @ApiParam({
    name: 'id',
    type: Number,
    example: 1,
  })
  @ApiBadRequestResponse({
    description: 'Invalid task ID',
  })
  @ApiNotFoundResponse({
    description: 'Task not found',
  })
  getTaskById(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: AuthenticatedRequest,
  ): Promise<TaskResponseDto> {
    const user = req.user;

    return this.tasksService.getTaskById(
      id,
      user.userId,
    );
  }
}