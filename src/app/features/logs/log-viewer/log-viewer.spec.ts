import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AttemptLog } from '../attempt-log/attempt-log';
import { CaptureLog } from '../capture-log/capture-log';
import { LogKind } from '../data/logs.model';
import { PostingLog } from '../posting-log/posting-log';
import { LogViewer } from './log-viewer';

// Las bitácoras del back tienen su propio spec: aquí solo importa cuál pinta el host.
@Component({ selector: 'app-capture-log', template: 'captura' })
class CaptureLogStub {}
@Component({ selector: 'app-posting-log', template: 'contabilizacion' })
class PostingLogStub {}
@Component({ selector: 'app-attempt-log', template: 'intentos' })
class AttemptLogStub {}

describe('LogViewer', () => {
  let fixture: ComponentFixture<LogViewer>;
  let el: HTMLElement;

  async function mount(kind: LogKind) {
    TestBed.configureTestingModule({ imports: [LogViewer] });
    TestBed.overrideComponent(LogViewer, {
      remove: { imports: [CaptureLog, PostingLog, AttemptLog] },
      add: { imports: [CaptureLogStub, PostingLogStub, AttemptLogStub] },
    });
    fixture = TestBed.createComponent(LogViewer);
    fixture.componentRef.setInput('kind', kind);
    el = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
  }

  const children = () => ['app-capture-log', 'app-posting-log', 'app-attempt-log'].filter((tag) => el.querySelector(tag));

  it.each([
    ['captura', 'app-capture-log'],
    ['contabilizacion', 'app-posting-log'],
    ['intentos', 'app-attempt-log'],
  ] as const)('%s pinta solo %s', async (kind, tag) => {
    await mount(kind);

    expect(children()).toEqual([tag]);
  });

  it('al cambiar kind cambia la bitácora pintada', async () => {
    await mount('captura');

    fixture.componentRef.setInput('kind', 'intentos');
    await fixture.whenStable();

    expect(children()).toEqual(['app-attempt-log']);
  });
});
