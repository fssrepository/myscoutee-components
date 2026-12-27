// @vitest-environment node
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { Popup } from './popup';

it('renders a nonmodal popup inline on the server before viewport positioning is available', () => {
  const html = renderToStaticMarkup(<Popup model={{title:'Details',backdrop:false,
    anchorRect:{left:30,top:200,width:320}}}>Guest list</Popup>);
  expect(html).toContain('aria-label="Details"');
  expect(html).toContain('aria-modal="false"');
  expect(html).toContain('Guest list');
  expect(html).not.toContain('ui-popup--anchored');
});
