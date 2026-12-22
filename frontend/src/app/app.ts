import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { AppStatus } from './core/pwa/app-status';
import { NoticeOutlet } from './shared/ui/notice-outlet';

@Component({
  selector: 'ev-root',
  imports: [RouterOutlet, NoticeOutlet, AppStatus],
  template: '<router-outlet /><ev-notice-outlet /><ev-app-status />',
})
export class App {}
