import { firstVisibleRow, scrollPadding, stickyGroupLabel, visiblePageLabel } from './smart-list-surface';

describe('Smart list viewport measurements', () => {
  function row(index: string, start: number, length = 20) {
    const element = document.createElement('div');
    element.dataset['smartListIndex'] = index;
    element.dataset['groupLabel'] = 'Heading ' + index;
    Object.defineProperty(element, 'offsetTop', { value: start });
    element.getBoundingClientRect = () => new DOMRect(start, start, length, length);
    return element;
  }

  it('keeps the first heading until the next boundary reaches the sticky header', () => {
    const sections = [row('a', 0), row('b', 60), row('c', 128)];
    expect(stickyGroupLabel([], 20, 10, 'Today')).toBe('Today');
    expect(stickyGroupLabel(sections, 0, 100, 'Today')).toBe('Heading a');
    expect(stickyGroupLabel(sections, 38, 20, 'Today')).toBe('Heading a');
    expect(stickyGroupLabel(sections, 39, 20, 'Today')).toBe('Heading b');
    expect(stickyGroupLabel(sections, 148, 20, 'Today')).toBe('Heading c');
  });

  it('uses the rendered page, its neighbor or the empty state while a page window changes', () => {
    const pages = [{ label: 'May' }, { label: 'June' }];
    expect(visiblePageLabel(pages, 1, 'Today')).toBe('Today');
    expect(visiblePageLabel(pages, 1, '')).toBe('June');
    expect(visiblePageLabel(pages, 2, '')).toBe('May');
    expect(visiblePageLabel([], 0, '')).toBeUndefined();
  });

  it.each([true, false])('tracks partially visible, virtualized and unmeasured rows on the horizontal axis=%s', horizontal => {
    const rows = [row('3', 0), row('4', 20), row('5', 40, 0)];
    expect(firstVisibleRow(rows, 19, horizontal)).toBe(4);
    expect(firstVisibleRow(rows, 40, horizontal)).toBe(5);
    expect(firstVisibleRow(rows, 99, horizontal)).toBe(3);
    expect(firstVisibleRow([], 0, horizontal)).toBeNull();
    expect(firstVisibleRow([row('pending', 0)], 0, horizontal)).toBeNull();
    expect(firstVisibleRow([row('-2', 0)], 0, horizontal)).toBe(0);
  });

  it('honors explicit CSS padding, including zero, and reserves header space only vertically', () => {
    const style = document.createElement('div').style;
    style.scrollPaddingLeft = '10px';
    style.scrollPaddingTop = '0px';
    expect(scrollPadding(style, true, 44)).toBe(10);
    expect(scrollPadding(style, false, 44)).toBe(0);
    expect(scrollPadding(undefined, false, 44)).toBe(44);
    expect(scrollPadding(undefined, true, 44)).toBe(0);
    expect(scrollPadding(document.createElement('div').style, false, 44)).toBe(44);
  });
});
