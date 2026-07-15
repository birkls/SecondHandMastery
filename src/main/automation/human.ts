import type { Locator, Page } from 'playwright';

/**
 * Menneskelignende interaktion. Al automatisering går gennem disse helpers,
 * så tempoet centralt kan skrues op/ned ("calm" giver længere pauser).
 */
export class Human {
  constructor(private readonly speed: 'calm' | 'normal') {}

  private factor(): number {
    return this.speed === 'calm' ? 1.8 : 1;
  }

  private rand(min: number, max: number): number {
    return Math.round((min + Math.random() * (max - min)) * this.factor());
  }

  async micro(page: Page): Promise<void> {
    await page.waitForTimeout(this.rand(120, 380));
  }

  async short(page: Page): Promise<void> {
    await page.waitForTimeout(this.rand(400, 1100));
  }

  async medium(page: Page): Promise<void> {
    await page.waitForTimeout(this.rand(1200, 2600));
  }

  async long(page: Page): Promise<void> {
    await page.waitForTimeout(this.rand(3000, 6000));
  }

  /** Klik med hover og naturlig micro-pause. */
  async click(locator: Locator): Promise<void> {
    const page = locator.page();
    await locator.scrollIntoViewIfNeeded();
    await this.micro(page);
    await locator.hover();
    await this.micro(page);
    await locator.click();
  }

  /** Skriv tekst tegn-for-tegn med varierende hastighed. */
  async type(locator: Locator, text: string): Promise<void> {
    const page = locator.page();
    await this.click(locator);
    await locator.fill(''); // ryd eksisterende indhold
    await this.micro(page);
    // pressSequentially simulerer rigtige tastetryk; delay pr. tegn varieres
    await locator.pressSequentially(text, { delay: this.rand(35, 95) });
    await this.micro(page);
  }

  /** Sæt en længere tekst ind i ét hug (beskrivelser) — fill + kort pause. */
  async paste(locator: Locator, text: string): Promise<void> {
    const page = locator.page();
    await this.click(locator);
    await locator.fill(text);
    await this.short(page);
  }
}
