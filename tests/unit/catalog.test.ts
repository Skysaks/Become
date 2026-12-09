import campaignJson from '../../content/campaign_catalog.json';
import questJson from '../../content/quest_catalog.json';
import { rankCampaignsForDimensions, validateCatalogs } from '@/domain/catalog';

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));

describe('content validation (A35)', () => {
  it('accepts the bundled seed catalogs', () => {
    const r = validateCatalogs(questJson, campaignJson);
    expect(r.issues).toEqual([]);
    expect(r.ok).toBe(true);
    expect(r.catalog!.campaignList).toHaveLength(8);
  });

  it('rejects phase gaps, unknown references, duplicate ids, missing locales and unsafe wording', () => {
    const camps = clone(campaignJson);
    camps.items[0]!.phases[1]!.start_day = 12; // gap
    camps.items[0]!.phases[0]!.quest_ids.push('physical.nope');
    const quests = clone(questJson);
    quests.items.push(clone(quests.items[0]!)); // duplicate id
    (quests.items[1]!.title as { en: string; fr: string }).fr = '';
    quests.items[2]!.criterion.en = 'Burn 500 calories.';
    const r = validateCatalogs(quests, camps);
    expect(r.ok).toBe(false);
    const text = r.issues.join('\n');
    expect(text).toMatch(/title\.fr/);
    // Schema failure stops further checks; verify the reference/gap checks separately.
    const r2 = validateCatalogs(questJson, camps);
    expect(r2.issues.join('\n')).toMatch(/gap\/overlap/);
    expect(r2.issues.join('\n')).toMatch(/unknown quest physical\.nope/);
    const q3 = clone(questJson);
    q3.items.push(clone(q3.items[0]!));
    q3.items[2]!.criterion.en = 'Burn 500 calories.';
    const r3 = validateCatalogs(q3, campaignJson);
    expect(r3.issues.join('\n')).toMatch(/duplicate id/);
    expect(r3.issues.join('\n')).toMatch(/unsafe wording/);
  });

  it('suggests campaigns by selected dimensions with Reset as the default tie-break', () => {
    const r = validateCatalogs(questJson, campaignJson).catalog!;
    expect(rankCampaignsForDimensions(r.campaignList, ['physical'])[0]!.id).toBe('movement');
    expect(rankCampaignsForDimensions(r.campaignList, ['financial', 'discipline'])[0]!.id).toBe('financial_foundations');
    expect(rankCampaignsForDimensions(r.campaignList, [])[0]!.id).toBe('reset');
  });
});
