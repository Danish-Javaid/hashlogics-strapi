// Debug script to inspect WordPress XML structure
const fs = require('fs');
const xml2js = require('xml2js');

const WORDPRESS_XML_PATH = '/home/danish/Projects/hashlogics/hashlogics.WordPress.2025-12-30.xml';

async function debugXML() {
  console.log('🔍 Reading WordPress XML file...\n');

  const xmlContent = fs.readFileSync(WORDPRESS_XML_PATH, 'utf-8');

  const parser = new xml2js.Parser({
    explicitArray: false,
    mergeAttrs: true,
    charkey: '_',
    trim: true,
    tagNameProcessors: [xml2js.processors.stripPrefix]
  });

  const result = await parser.parseStringPromise(xmlContent);
  const items = result.rss.channel.item;

  // Get first published blog post
  const posts = Array.isArray(items) ? items : [items];
  const firstPost = posts.find(item => item.post_type === 'post' && item.status === 'publish');

  console.log('📊 First Blog Post Structure:\n');
  console.log('Available fields:');
  console.log(Object.keys(firstPost));

  console.log('\n📝 Post Details:');
  console.log('Title:', firstPost.title);
  console.log('Slug:', firstPost.post_name);
  console.log('Status:', firstPost.status);
  console.log('Author:', firstPost.creator);

  console.log('\n📄 Content fields:');
  console.log('Has "encoded":', !!firstPost.encoded);
  console.log('Type of "encoded":', typeof firstPost.encoded);

  if (firstPost.encoded) {
    console.log('Encoded is array:', Array.isArray(firstPost.encoded));
    if (Array.isArray(firstPost.encoded)) {
      console.log('Array length:', firstPost.encoded.length);
      console.log('Array item types:', firstPost.encoded.map((item, i) => `${i}: ${typeof item} (length: ${item?.length || 0})`));
    }

    // Process content the same way as import script
    let content = firstPost.encoded;
    if (Array.isArray(content)) {
      content = content.filter(c => c && c.trim()).join('\n');
    } else if (typeof content === 'object') {
      content = content._ || content['_'] || '';
    }

    if (typeof content === 'string') {
      console.log('\n✅ Successfully extracted content!');
      console.log('Content length:', content.length, 'characters');
      console.log('Content preview (first 300 chars):\n');
      console.log(content.substring(0, 300) + '...\n');
    } else {
      console.log('❌ Content is still not a string:', typeof content);
    }
  }

  console.log('\n🏷️ Category structure:');
  const categories = Array.isArray(firstPost.category) ? firstPost.category : [firstPost.category];
  categories.forEach((cat, i) => {
    console.log(`Category ${i + 1}:`, cat);
  });

  console.log('\n📋 Post meta structure:');
  if (firstPost.postmeta) {
    const metas = Array.isArray(firstPost.postmeta) ? firstPost.postmeta : [firstPost.postmeta];
    const yoastMetas = metas.filter(m => m.meta_key && m.meta_key.includes('yoast'));
    console.log('Total post meta:', metas.length);
    console.log('Yoast SEO metas:', yoastMetas.length);
    yoastMetas.slice(0, 5).forEach(m => {
      console.log(`  ${m.meta_key}:`, m.meta_value?.substring(0, 50));
    });
  }

  console.log('\n✅ Debug complete!\n');
}

debugXML().catch(console.error);
