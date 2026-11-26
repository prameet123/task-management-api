CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX "task_title_trgm_idx"
ON "Task"
USING GIN ("title" gin_trgm_ops);