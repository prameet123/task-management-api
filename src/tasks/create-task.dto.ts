import { IsEnum, IsIn, IsNotEmpty, IsNumber, IsString, Min } from 'class-validator';
import { PartialType } from '@nestjs/mapped-types';
import type { taskStatus } from './tasks.response';
import { TaskStatus } from '../generated/prisma/client';
import { ApiProperty } from '@nestjs/swagger';

export class CreateTaskDto {
  @ApiProperty({
    example: 'Task title',
    description: 'Task title',
  })
  @IsNotEmpty()
  @IsString()
  title: string;
  @ApiProperty({
    example: TaskStatus.PENDING,
    description: 'Task status',
  })
  @IsNotEmpty()
  @IsEnum(TaskStatus)
  status: taskStatus;
}

export class UpdateTaskDto extends PartialType(CreateTaskDto) {
  @ApiProperty({
    example: 'Updated task title',
    description: 'Updated task title',
  })
  @IsNotEmpty()
  @IsString()
  title: string;
  @ApiProperty({
    example: TaskStatus.COMPLETED,
    description: 'Task status',
  })
  @IsNotEmpty()
  @IsEnum(TaskStatus)
  status: taskStatus;
}
