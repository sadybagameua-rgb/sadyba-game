import { describe, expect, it } from 'vitest';
import names from '../../data/workerNames.json';
import { makeWorker } from '../../testUtils/workerFixture';
import { workerIdentity } from './workerIdentity';

describe('ідентичність працівника', () => {
  it('детермінована і походить із пулу імен', () => {
    const worker = makeWorker({ workerId: 'w', specialtyId: 'S-01' });
    const identity = workerIdentity(42, worker);
    expect(workerIdentity(42, worker)).toEqual(identity);
    const [first, surname] = identity.fullName.split(' ');
    expect(names.first.find((item) => item.name === first)?.gender).toBe(identity.portrait.gender);
    expect(names.surnames).toContain(surname);
    expect(workerIdentity(42, { ...worker, hiredAtMinute: 1440 })).not.toEqual(identity);
  });

  it('дотримується діапазонів і правил головних уборів', () => {
    for (let i = 0; i < 200; i += 1) {
      const { portrait } = workerIdentity(i, makeWorker({ workerId: `w-${i}`, specialtyId: 'S-01' }));
      expect(portrait.skin).toBeGreaterThanOrEqual(0);
      expect(portrait.skin).toBeLessThan(5);
      expect(portrait.hairStyle).toBeLessThan(6);
      expect(portrait.hairColor).toBeLessThan(6);
      expect(portrait.cloth).toBeLessThan(6);
      expect(portrait.accent).toBeLessThan(3);
    }
    for (const [specialtyId, headwear] of [['S-01', 'cap'], ['S-02', 'helmet'], ['S-09', 'hat'], ['S-30', 'none']] as const) {
      expect(workerIdentity(42, makeWorker({ workerId: 'w', specialtyId })).portrait.headwear).toBe(headwear);
    }
  });
});
