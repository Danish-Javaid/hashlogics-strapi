const { parseDocument } = require('htmlparser2');
const { textContent } = require('domutils');

/**
 * Convert HTML to Strapi v5 Blocks format
 * Preserves headings, bold, italic, links, lists, and paragraphs
 */
function htmlToStrapiBlocks(html) {
  if (!html || typeof html !== 'string') return [];

  try {
    // Clean up the HTML
    const cleanHtml = html
      .replace(/&nbsp;/g, ' ')
      .replace(/\r\n/g, '\n')
      .replace(/\n\s*\n/g, '\n\n')
      .trim();

    if (!cleanHtml) return [];

    const dom = parseDocument(cleanHtml);
    const blocks = [];

    function processNode(node) {
      if (node.type === 'text') {
        const text = node.data.trim();
        if (text) {
          return { type: 'text', text };
        }
        return null;
      }

      if (node.type === 'tag') {
        const tagName = node.name.toLowerCase();

        // Headings
        if (/^h[1-6]$/.test(tagName)) {
          const level = parseInt(tagName[1]);
          const text = textContent(node).trim();
          if (text) {
            blocks.push({
              type: 'heading',
              level,
              children: [{ type: 'text', text }]
            });
          }
          return null;
        }

        // Paragraphs
        if (tagName === 'p') {
          const children = processChildren(node);
          if (children && children.length > 0) {
            blocks.push({
              type: 'paragraph',
              children
            });
          }
          return null;
        }

        // Unordered lists
        if (tagName === 'ul') {
          const listItems = [];
          node.children.forEach(child => {
            if (child.type === 'tag' && child.name === 'li') {
              const text = textContent(child).trim();
              if (text) {
                listItems.push({
                  type: 'list-item',
                  children: [{ type: 'text', text }]
                });
              }
            }
          });
          if (listItems.length > 0) {
            blocks.push({
              type: 'list',
              format: 'unordered',
              children: listItems
            });
          }
          return null;
        }

        // Ordered lists
        if (tagName === 'ol') {
          const listItems = [];
          node.children.forEach(child => {
            if (child.type === 'tag' && child.name === 'li') {
              const text = textContent(child).trim();
              if (text) {
                listItems.push({
                  type: 'list-item',
                  children: [{ type: 'text', text }]
                });
              }
            }
          });
          if (listItems.length > 0) {
            blocks.push({
              type: 'list',
              format: 'ordered',
              children: listItems
            });
          }
          return null;
        }

        // Links
        if (tagName === 'a') {
          const href = node.attribs?.href;
          const text = textContent(node).trim();
          if (href && text) {
            return {
              type: 'link',
              url: href,
              children: [{ type: 'text', text }]
            };
          }
          return null;
        }

        // Bold/Strong
        if (tagName === 'strong' || tagName === 'b') {
          const text = textContent(node).trim();
          if (text) {
            return { type: 'text', text, bold: true };
          }
          return null;
        }

        // Italic/Emphasis
        if (tagName === 'em' || tagName === 'i') {
          const text = textContent(node).trim();
          if (text) {
            return { type: 'text', text, italic: true };
          }
          return null;
        }

        // Code
        if (tagName === 'code') {
          const text = textContent(node).trim();
          if (text) {
            return { type: 'text', text, code: true };
          }
          return null;
        }

        // Images - keep as HTML in paragraph since Strapi image blocks require media library upload
        if (tagName === 'img') {
          const src = node.attribs?.src;
          const alt = node.attribs?.alt || '';
          const width = node.attribs?.width;
          const height = node.attribs?.height;
          const className = node.attribs?.class || '';

          if (src) {
            // Create HTML string for the image
            let imgHtml = `<img src="${src}" alt="${alt}"`;
            if (width) imgHtml += ` width="${width}"`;
            if (height) imgHtml += ` height="${height}"`;
            if (className) imgHtml += ` class="${className}"`;
            imgHtml += ' />';

            // Add as paragraph with HTML content
            blocks.push({
              type: 'paragraph',
              children: [{ type: 'text', text: imgHtml }]
            });
          }
          return null;
        }

        // For other tags, process children
        return processChildren(node);
      }

      return null;
    }

    function processChildren(node) {
      if (!node.children || node.children.length === 0) {
        return null;
      }

      const children = [];

      for (const child of node.children) {
        const result = processNode(child);
        if (result) {
          if (Array.isArray(result)) {
            children.push(...result);
          } else {
            children.push(result);
          }
        }
      }

      return children.length > 0 ? children : null;
    }

    // Process all top-level nodes
    if (dom.children) {
      for (const node of dom.children) {
        if (node.type === 'tag' && node.name === 'body') {
          // If there's a body tag, process its children
          for (const child of node.children) {
            processNode(child);
          }
        } else {
          processNode(node);
        }
      }
    }

    // If no blocks were created, create a simple paragraph
    if (blocks.length === 0) {
      const plainText = cleanHtml
        .replace(/<[^>]+>/g, '') // Strip all HTML tags
        .trim();

      if (plainText) {
        // Split into paragraphs
        const paragraphs = plainText.split('\n\n').filter(p => p.trim());
        paragraphs.forEach(text => {
          blocks.push({
            type: 'paragraph',
            children: [{ type: 'text', text: text.trim() }]
          });
        });
      }
    }

    return blocks;

  } catch (error) {
    console.error('Error converting HTML to blocks:', error.message);

    // Fallback: create simple text blocks
    const plainText = html.replace(/<[^>]+>/g, '').trim();
    if (plainText) {
      return [{
        type: 'paragraph',
        children: [{ type: 'text', text: plainText.substring(0, 5000) }]
      }];
    }
    return [];
  }
}

module.exports = { htmlToStrapiBlocks };
