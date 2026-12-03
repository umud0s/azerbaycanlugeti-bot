/* eslint-disable @typescript-eslint/no-explicit-any */
import { api } from './api.js';
import type { Field, FormDef, Opt, Pill } from './types.js';

export function crudForm(endpoint: string, fields: Field[], titleNew: string, titleEdit: string): FormDef {
  return {
    title: (item) => (item ? titleEdit : titleNew),
    fields,
    submit: async (values, item) => {
      if (item) await api('PATCH', `${endpoint}/${item.id}`, values);
      else await api('POST', endpoint, values);
    },
    remove: async (item) => { await api('DELETE', `${endpoint}/${item.id}`); },
  };
}

export const blank: Opt = ['', '—'];
export const withBlank = (o: Opt[]): Opt[] => [blank, ...o];

export function pillFor(map: Record<string, [string, Pill[1]]>, status: string): Pill {
  const m = map[status];
  return m ? [m[0], m[1]] : [status, ''];
}

export const sum = (xs: number[]): number => xs.reduce((a, b) => a + b, 0);
export const plural = (n: number, one: string): string => `${n} ${one}`;
