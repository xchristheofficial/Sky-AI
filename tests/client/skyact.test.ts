// SkyAct writes real files, so the guards that decide *what* may be written are the
// most important untested code in the client: names may not carry a path, a hidden
// prefix or a reserved device name, and no task becomes a shell command.
import { describe, expect, it } from 'vitest';
import { computerTask, draftFromAnswer, editable, planTask, validateName } from '../../src/lib/skyact';

describe('validateName', () => {
  it('accepts ordinary document and code names', () => {
    expect(validateName('plan.md')).toBe('plan.md');
    expect(validateName('  budget.csv  ')).toBe('budget.csv');
    expect(validateName('Trip notes.txt')).toBe('Trip notes.txt');
    expect(validateName('Trip', true)).toBe('Trip');
    expect(validateName(' name.txt')).toBe('name.txt');
  });

  it('refuses paths, traversal and hidden files', () => {
    for (const bad of ['../etc/passwd', 'a/b.txt', 'C:\\temp\\a.txt', '.env', '/etc/hosts', 'a\0.txt']) {
      expect(() => validateName(bad), bad).toThrow();
    }
  });

  it('refuses reserved device names and trailing dots', () => {
    for (const bad of ['con.txt', 'AUX.md', 'nul', 'com1.txt', 'lpt9.csv', 'notes.txt.']) {
      expect(() => validateName(bad), bad).toThrow();
    }
  });

  it('refuses empty, overlong and non-text names', () => {
    expect(() => validateName('')).toThrow();
    expect(() => validateName('a'.repeat(151))).toThrow();
    expect(() => validateName('photo.png')).toThrow();
    expect(() => validateName('archive.zip')).toThrow();
  });
});

describe('editable', () => {
  it('opens text and code, not binaries or dotfiles', () => {
    expect(editable('notes.md')).toBe(true);
    expect(editable('main.ts')).toBe(true);
    expect(editable('.env')).toBe(false);
    expect(editable('photo.png')).toBe(false);
  });
});

describe('computerTask', () => {
  it('maps app and media asks to the approved vocabulary', () => {
    expect(computerTask('open calculator')).toBe('calculator');
    expect(computerTask('Open the Calculator?')).toBe('calculator');
    expect(computerTask('open my documents folder')).toBe('documents');
    expect(computerTask('can you open vs code')).toBeUndefined();
    expect(computerTask('open vs code')).toBe('code');
    expect(computerTask('turn the volume up')).toBe('louder');
    expect(computerTask('mute')).toBe('mute');
    expect(computerTask('skip this song')).toBe('next');
    expect(computerTask('previous track')).toBe('previous');
  });

  it('does not claim screenshots or unknown apps', () => {
    expect(computerTask('take a screenshot')).toBeUndefined();
    expect(computerTask('open spotify')).toBeUndefined();
    expect(computerTask('open calculator and delete my files')).toBeUndefined();
  });
});

describe('planTask', () => {
  it('routes screenshots and folder pickers', () => {
    expect(planTask('capture my screen')).toEqual({ kind: 'capture' });
    expect(planTask('open a folder')).toEqual({ kind: 'connect' });
    expect(planTask('choose a file')).toEqual({ kind: 'open' });
  });

  it('writes a named file with its text', () => {
    expect(planTask('create a file called plan.md that says buy milk')).toEqual({
      kind: 'file', file: { name: 'plan.md', text: 'buy milk' },
    });
  });

  it('creates a folder of files', () => {
    const plan = planTask('create folder Trip with plan.md and budget.csv');
    expect(plan.kind).toBe('directory');
    if (plan.kind !== 'directory') return;
    expect(plan.name).toBe('Trip');
    expect(plan.files.map(file => file.name)).toEqual(['plan.md', 'budget.csv']);
  });

  it('refuses duplicate and unsafe names inside a folder', () => {
    expect(() => planTask('create folder Trip with plan.md and plan.md')).toThrow(/unique/i);
    expect(() => planTask('create folder Trip with ../bad.md')).toThrow(/simple name/i);
    expect(() => planTask('create folder a/b')).toThrow(/simple name/i);
  });

  it('treats a known folder as a hint, never as a path', () => {
    const plan = planTask('create a file in Documents called plan.md that says hi');
    expect(plan.kind).toBe('file');
    if (plan.kind !== 'file') return;
    expect(plan.file.startIn).toBe('documents');
    expect(plan.file.name).toBe('plan.md');
  });

  it('opens an editable file and explains why a binary one cannot be opened', () => {
    expect(planTask('open notes.md')).toEqual({ kind: 'entry', name: 'notes.md' });
    expect(() => planTask('open photo.png')).toThrow(/text and code files/i);
  });

  it('edits an open file by instruction', () => {
    const file = { name: 'notes.md', text: 'red\nblue', initial: 'red\nblue', dirty: false };
    expect(planTask('replace red with green', file)).toEqual({ kind: 'edit', text: 'green\nblue' });
    expect(planTask('append: done', file)).toEqual({ kind: 'edit', text: 'red\nblue\ndone' });
    expect(planTask('uppercase', file)).toEqual({ kind: 'edit', text: 'RED\nBLUE' });
    expect(() => planTask('replace pink with green', file)).toThrow(/wasn’t found/i);
  });

  it('refuses system actions instead of guessing', () => {
    for (const task of ['delete my files', 'install chrome', 'restart the computer', 'send an email']) {
      expect(() => planTask(task), task).toThrow(/supported computer action/i);
    }
  });

  it('falls back to writing a draft with the right extension', () => {
    const python = planTask('write a python script to rename files');
    expect(python.kind).toBe('ai');
    if (python.kind !== 'ai') return;
    expect(python.name).toBe('Draft.py');
    const page = planTask('build me a landing page');
    expect(page.kind === 'ai' && page.name).toBe('index.html');
  });

  it('asks for a task rather than planning nothing', () => {
    expect(() => planTask('   ')).toThrow(/describe a task/i);
  });
});

describe('draftFromAnswer', () => {
  it('names a fence by its language', () => {
    expect(draftFromAnswer('Here you go:\n```python\nprint(1)\n```')).toEqual({ name: 'main.py', text: 'print(1)' });
  });

  it('saves html as a page and prose as markdown', () => {
    expect(draftFromAnswer('<section>hi</section>').name).toBe('index.html');
    expect(draftFromAnswer('Just some prose.').name).toBe('Sky response.md');
  });
});
