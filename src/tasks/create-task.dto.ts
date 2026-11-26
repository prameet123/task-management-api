import { IsEnum, IsIn, IsNotEmpty, IsNumber, IsString, Min } from 'class-validator';
import { PartialType } from '@nestjs/mapped-types';
import type { taskStatus } from './tasks.response';
import { TaskStatus } from '../generated/prisma/client';

export class CreateTaskDto {
  @IsNotEmpty()
  @IsString()
  title: string;
  @IsNotEmpty()
  @IsEnum(TaskStatus)
  status: taskStatus;
}

export class UpdateTaskDto extends PartialType(CreateTaskDto) {

}
