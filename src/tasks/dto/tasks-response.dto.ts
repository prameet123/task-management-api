import { ApiProperty } from '@nestjs/swagger';
import { TaskStatus } from '../../generated/prisma/browser';

export class TaskDataDto {
  @ApiProperty({
    example: 'Complete Docker integration',
    description: 'Task title',
  })
  title: string;

  @ApiProperty({
    enum: TaskStatus,
    example: TaskStatus.PENDING,
    description: 'Current task status',
  })
  status: TaskStatus;
}

export class TaskResponseDto {
  @ApiProperty({ example: true })
  success: boolean;

  @ApiProperty({ type: TaskDataDto })
  data: TaskDataDto;
}

export class TasksListResponseDto {
  @ApiProperty({ example: true })
  success: boolean;

  @ApiProperty({
    type: [TaskDataDto],
    description: 'List of tasks',
  })
  data: TaskDataDto[];
}

export class DeleteTaskResponseDto {
  @ApiProperty({
    example: true,
    type: Boolean,
  })
  success: boolean;

  @ApiProperty({
    type: 'object',
    nullable: true,
    example: null,
    description: 'No data returned after deletion',
    additionalProperties: false,
  })
  data: null;
}
