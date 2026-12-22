import { TestBed } from '@angular/core/testing';
import { TranslateService } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';
import { provideTestUi } from '../../../testing/test-providers';
import { testReview } from '../../../testing/studio-fixtures';
import { Review } from '../../core/api/studio.models';
import { ReviewCard } from './review-card';

describe('ReviewCard event type', () => {
  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [provideTestUi()] });
    await firstValueFrom(TestBed.inject(TranslateService).use('hi'));
  });

  async function render(review: Review): Promise<string> {
    const fixture = TestBed.createComponent(ReviewCard);
    fixture.componentRef.setInput('review', review);
    await fixture.whenStable();
    return (fixture.nativeElement as HTMLElement).textContent ?? '';
  }

  it("shows a listed event type in the reader's language", async () => {
    const text = await render(testReview(1, { eventType: 'sangeet', eventTypeName: 'Sangeet' }));
    expect(text).toContain('संगीत');
    expect(text).not.toContain('Sangeet');
  });

  it('shows the name as sent when there is no code', async () => {
    expect(await render(testReview(1, { eventType: null, eventTypeName: 'Annual kitty party' }))).toContain('Annual kitty party');
    expect(await render(testReview(2, { eventTypeName: 'Sangeet' }))).toContain('Sangeet');
  });
});
