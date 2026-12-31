type Child = Node | string | false | null;

/** Makes an element, with whatever properties and children it is to have. */
export function h<Tag extends keyof HTMLElementTagNameMap>(
  tag: Tag,
  props: Partial<HTMLElementTagNameMap[Tag]> = {},
  ...children: Child[]
): HTMLElementTagNameMap[Tag] {
  const element = Object.assign(document.createElement(tag), props);
  element.append(
    ...children.filter((child) => child !== false && child !== null),
  );
  return element;
}

export const button = (
  text: string,
  onclick: () => void,
  props: Partial<HTMLButtonElement> = {},
) => h("button", { type: "button", textContent: text, onclick, ...props });
