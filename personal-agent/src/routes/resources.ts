import { z } from 'zod';
import type { FastifyInstance } from 'fastify';
import type { Db } from '../db/index.js';
import { registerCrud, text, reqText, moneyQ, type ResourceSpec } from './crud.js';

const optText = text().nullish();
const pct = z.number().int().min(0).max(100);

const specs: ResourceSpec[] = [
  {
    path: 'tasks', table: 'tasks', searchFields: ['title', 'assignee', 'form'], orderBy: "due_at IS NULL, due_at, id",
    create: z.object({
      title: reqText(), due_at: optText, assignee: optText, form: optText,
      status: z.enum(['planned', 'doing', 'waiting', 'done', 'late']).optional(),
      remind_before_min: z.number().int().min(0).max(100000).nullish(),
    }),
  },
  {
    path: 'meetings', table: 'meetings', searchFields: ['topic', 'with_whom', 'place', 'result'], orderBy: 'at IS NULL, at DESC, id',
    create: z.object({
      topic: reqText(), at: optText, with_whom: optText, place: optText,
      status: z.enum(['planned', 'held', 'cancelled']).optional(), result: optText,
    }),
  },
  {
    path: 'projects', table: 'projects', searchFields: ['name', 'kind'], orderBy: 'id DESC',
    create: z.object({
      name: reqText(), kind: optText, status: z.enum(['active', 'waiting', 'done']).optional(),
      progress: pct.optional(), due_date: optText, budget_q: moneyQ.nullish(),
    }),
  },
  {
    path: 'health-entries', table: 'health_entries', searchFields: ['title', 'kind'], orderBy: 'at IS NULL, at, id',
    create: z.object({
      title: reqText(), kind: optText, at: optText,
      status: z.enum(['planned', 'done', 'waiting']).optional(), remind_before_min: z.number().int().min(0).max(100000).nullish(),
    }),
  },
  {
    path: 'movies', table: 'movies', searchFields: ['title', 'genre'], orderBy: 'id DESC',
    create: z.object({
      title: reqText(), genre: optText, year: z.number().int().min(1888).max(2100).nullish(),
      runtime_min: z.number().int().min(1).max(1000).nullish(), where_to_watch: optText, with_whom: optText,
      status: z.enum(['to_watch', 'watched']).optional(), rating: z.number().int().min(1).max(10).nullish(),
    }),
  },
  {
    path: 'home-ideas', table: 'home_ideas', searchFields: ['title', 'room'], orderBy: 'id DESC',
    create: z.object({
      title: reqText(), room: optText, est_price_q: moneyQ.nullish(),
      priority: z.enum(['high', 'medium', 'low']).optional(), status: z.enum(['idea', 'planned', 'done']).optional(),
    }),
  },
  {
    path: 'trips', table: 'trips', searchFields: ['place'], orderBy: 'id DESC',
    create: z.object({
      place: reqText(), dates_text: optText, budget_q: moneyQ.nullish(),
      status: z.enum(['idea', 'planned', 'booked', 'done']).optional(), progress: pct.optional(),
    }),
  },
];

export function registerResources(app: FastifyInstance, db: Db): void {
  for (const s of specs) registerCrud(app, db, s);
}
