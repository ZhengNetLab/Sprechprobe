// The scenes of a project marked as learned while shadowing, each with a
// button to put it back.
import type { ProjectData } from '../project.ts';
import type { Shadowing } from '../shadowing.ts';
import { button, contentText, h } from '../dom.ts';
import { pageShell } from './page.ts';
import { msg, pickContent, setLabel, t, titleOf } from '../i18n.ts';

export function learnedPage(project: ProjectData, shadowing: Shadowing, onBack: () => void): HTMLElement {
  const content = h('div', 'learned-list');

  function fill(): void {
    const scenes = shadowing.learnedScenes();
    if (!scenes.length) {
      content.replaceChildren(h('p', 'empty', msg('learnedEmpty')));
      return;
    }
    content.replaceChildren(h('ul', 'scene-list', ...scenes.map((scene) => {
      const back = button(msg('putBack'), 'btn btn-small', async () => {
        back.disabled = true;
        try {
          await shadowing.putBack(scene);
        } catch (e) {
          console.error(e);
          alert(t('shadowingSaveFailed'));
        }
        fill();
      });
      setLabel(back, 'aria-label', () => `${t('putBack')} · ${pickContent(scene.title, scene.title_en)}`);
      return h(
        'li',
        'scene-item learned-item',
        h(
          'div',
          'scene-main',
          contentText('div', 'scene-title', scene.title, scene.title_en),
          contentText('div', 'scene-context', scene.focus_zh, scene.focus_en),
        ),
        back,
      );
    })));
  }

  fill();
  return pageShell(() => titleOf(project), onBack, h('h1', 'display-title', msg('learned')), content);
}
