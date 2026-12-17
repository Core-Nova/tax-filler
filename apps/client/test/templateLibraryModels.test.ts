import type { FirmTemplate } from '@taxfiller/api-types';
import { describe, expect, it } from 'vitest';
import {
  contentOf,
  contextOf,
  emptyForm,
  errorKeyOf,
  fieldsIn,
  formOf,
  formProblem,
  inputOf,
  unknownFields,
  withField,
} from '../src/features/firm/model/templateLibrary';

const ALLOWED = ['client.name', 'job.period', 'deadline'];

describe('templates library model (AF38)', () => {
  it('builds the content of each kind and leaves out what the kind does not use', () => {
    const task = {
      ...emptyForm('task_list'),
      name: ' Return ',
      items: [
        { text: 'Collect for {job.period}', dueInDays: '-10', urgent: false },
        { text: 'File it', dueInDays: '0', urgent: true },
        { text: '   ', dueInDays: '5', urgent: true },
      ],
    };
    expect(inputOf(task)).toEqual({
      kind: 'task_list',
      name: 'Return',
      content: {
        items: [
          { text: 'Collect for {job.period}', dueInDays: -10 },
          { text: 'File it', dueInDays: 0, priority: 'urgent' },
        ],
      },
    });
    const check = {
      ...emptyForm('checklist'),
      items: [{ text: 'Look', dueInDays: '3', urgent: true }],
    };
    expect(contentOf(check)).toEqual({ items: [{ text: 'Look' }] });
    const request = {
      ...emptyForm('request_list'),
      title: 'Docs for {job.title}',
      dueInDays: '14',
      items: [{ text: 'Payslips', dueInDays: '', urgent: false }],
    };
    expect(contentOf(request)).toEqual({
      title: 'Docs for {job.title}',
      dueInDays: 14,
      items: [{ text: 'Payslips' }],
    });
    expect(contentOf({ ...emptyForm('message'), subject: 'S', body: 'B' })).toEqual({
      subject: 'S',
      body: 'B',
    });
  });

  it('reads a saved template back into the form', () => {
    const template = {
      kind: 'request_list',
      name: 'Docs',
      content: { title: 'T', dueInDays: 7, items: [{ text: 'A' }] },
    } as FirmTemplate;
    expect(formOf(template)).toMatchObject({
      kind: 'request_list',
      name: 'Docs',
      title: 'T',
      dueInDays: '7',
      items: [{ text: 'A', dueInDays: '', urgent: false }],
    });
  });

  it('names what is missing before a save is sent', () => {
    expect(formProblem(emptyForm('message'))).toBe('name');
    expect(formProblem({ ...emptyForm('message'), name: 'N' })).toBe('subject');
    expect(formProblem({ ...emptyForm('message'), name: 'N', subject: 'S' })).toBe('body');
    expect(formProblem({ ...emptyForm('checklist'), name: 'N' })).toBe('items');
    const task = {
      ...emptyForm('task_list'),
      name: 'N',
      items: [{ text: 'A', dueInDays: '1.5', urgent: false }],
    };
    expect(formProblem(task)).toBe('due');
    expect(
      formProblem({ ...task, items: [{ text: 'A', dueInDays: '-3', urgent: false }] }),
    ).toBeNull();
  });

  it('finds the fields of a text and the ones no template may use', () => {
    expect(fieldsIn('Hi {client.name}, {job.period} {client.name} {} { x } {A.b}')).toEqual([
      'client.name',
      'job.period',
    ]);
    const form = { ...emptyForm('message'), subject: '{deadline}', body: 'Dear {client.nme} {x}' };
    expect(unknownFields(form, ALLOWED)).toEqual(['client.nme', 'x']);
  });

  it('puts a picked field after the text with one space', () => {
    expect(withField('', 'deadline')).toBe('{deadline}');
    expect(withField('Due', 'deadline')).toBe('Due {deadline}');
    expect(withField('Due ', 'deadline')).toBe('Due {deadline}');
  });

  it('gives the context only the names it knows, and a refusal without text reads as generic', () => {
    expect(contextOf({ clientName: 'A', senderName: 'S' })).toEqual({
      'client.name': 'A',
      'sender.name': 'S',
    });
    expect(contextOf({ clientName: '' })).toEqual({});
    expect(errorKeyOf('duplicate')).toBe('firm.tplib.error.duplicate');
    expect(errorKeyOf('anything')).toBe('firm.tplib.error.generic');
  });
});
