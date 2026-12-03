import { CREATE_ACTION_ORDER, createActionsFor } from '../createActions';

const owner = { canAskCare: true };
const noDog = { canAskCare: false };

describe('createActionsFor', () => {
  it('keeps the default order on « Carte », where the walk already comes first', () => {
    expect(createActionsFor('index', owner)).toEqual([
      'walk',
      'care',
      'souvenir',
      'dog',
      'organization',
    ]);
  });

  it('puts the souvenir first on « Fil »', () => {
    expect(createActionsFor('feed', owner)).toEqual([
      'souvenir',
      'walk',
      'care',
      'dog',
      'organization',
    ]);
  });

  it('puts « Ajouter un chien » first on « Profil »', () => {
    expect(createActionsFor('profile', owner)).toEqual([
      'dog',
      'walk',
      'care',
      'souvenir',
      'organization',
    ]);
  });

  it('keeps the default order on « Discussions »', () => {
    expect(createActionsFor('inbox', owner)).toEqual([...CREATE_ACTION_ORDER]);
  });

  it.each([null, undefined, '', 'nowhere'])('keeps the default order for the tab %p', (tab) => {
    expect(createActionsFor(tab, owner)).toEqual([...CREATE_ACTION_ORDER]);
  });

  it.each(['index', 'feed', 'inbox', 'profile'])(
    'leaves the care request out on %s for a member with no dog to entrust',
    (tab) => {
      const ids = createActionsFor(tab, noDog);
      expect(ids).not.toContain('care');
      expect(ids).toHaveLength(CREATE_ACTION_ORDER.length - 1);
    },
  );

  it('lists every action once, whatever the tab', () => {
    for (const tab of ['index', 'feed', 'inbox', 'profile']) {
      expect([...createActionsFor(tab, owner)].sort()).toEqual([...CREATE_ACTION_ORDER].sort());
    }
  });
});
