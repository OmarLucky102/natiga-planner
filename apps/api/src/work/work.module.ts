import { Module } from '@nestjs/common';
import { AreasController } from './areas.controller.js';
import { Areas } from './areas.js';
import { EntriesController } from './entries.controller.js';
import { Entries } from './entries.js';
import { LabelsController } from './labels.controller.js';
import { Labels } from './labels.js';
import { ProjectsController } from './projects.controller.js';
import { Projects } from './projects.js';
import { SearchController } from './search.controller.js';
import { Search } from './search.js';
import { TasksController } from './tasks.controller.js';
import { Tasks } from './tasks.js';
import { Timer } from './timer.js';

@Module({
  controllers: [AreasController, LabelsController, ProjectsController, TasksController, EntriesController, SearchController],
  providers: [Areas, Labels, Projects, Tasks, Timer, Entries, Search],
})
export class WorkModule {}
