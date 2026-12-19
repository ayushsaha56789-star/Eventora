import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { NoticeOutlet } from './shared/ui/notice-outlet';

@Component({
  selector: 'ev-root',
  imports: [RouterOutlet, NoticeOutlet],
  template: '<router-outlet /><ev-notice-outlet />',
})
export class App {}
