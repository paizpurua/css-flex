import postcss, { Root } from 'postcss';
import postcssScss from 'postcss-scss';
import postcssLess from 'postcss-less';
import { StyleSyntax } from './types';

/** Per-language parsing strategy: supporting another format does not touch the rest of the code. */
export function parseStyles(text: string, syntax: StyleSyntax): Root {
  switch (syntax) {
    case 'scss':
      return postcssScss.parse(text) as unknown as Root;
    case 'less':
      return postcssLess.parse(text) as unknown as Root;
    default:
      return postcss.parse(text);
  }
}
