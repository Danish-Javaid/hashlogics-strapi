// Load environment variables from .env file
require('dotenv').config();

const fs = require('fs');
const path = require('path');
const xml2js = require('xml2js');
const axios = require('axios');
const FormData = require('form-data');
const { htmlToStrapiBlocks } = require('./html-to-blocks');

// Configuration
const WORDPRESS_XML_PATH = process.env.WP_XML_PATH || path.join(__dirname, '..', 'hashlogics.WordPress.2025-12-30.xml');
const STRAPI_URL = process.env.STRAPI_URL || 'http://localhost:1337';
const STRAPI_API_TOKEN = process.env.STRAPI_API_TOKEN; // You'll need to generate this in Strapi

// Read WordPress XML file
async function readWordPressXML() {
  console.log('📖 Reading WordPress XML file...');
  const xmlContent = fs.readFileSync(WORDPRESS_XML_PATH, 'utf-8');

  const parser = new xml2js.Parser({
    explicitArray: false,
    mergeAttrs: true,
    charkey: '_',
    trim: true,
    tagNameProcessors: [xml2js.processors.stripPrefix]
  });

  const result = await parser.parseStringPromise(xmlContent);
  return result.rss.channel.item;
}

// Filter only blog posts (not pages or attachments)
function filterBlogPosts(items) {
  const posts = Array.isArray(items) ? items : [items];

  return posts.filter(item => {
    return item.post_type === 'post' && item.status === 'publish';
  });
}

// Build a map of attachment IDs to image URLs
function buildAttachmentMap(items) {
  const posts = Array.isArray(items) ? items : [items];
  const attachmentMap = {};

  posts.forEach(item => {
    if (item.post_type === 'attachment' && item.attachment_url) {
      const attachmentId = item.post_id;
      attachmentMap[attachmentId] = item.attachment_url;
    }
  });

  console.log(`📎 Found ${Object.keys(attachmentMap).length} attachments in XML`);
  return attachmentMap;
}

// Extract SEO data from WordPress post meta
function extractSEOData(postmeta) {
  if (!postmeta) return {};

  const metaArray = Array.isArray(postmeta) ? postmeta : [postmeta];
  const seoData = {};

  metaArray.forEach(meta => {
    const key = meta.meta_key;
    const value = meta.meta_value;

    if (key === '_yoast_wpseo_title') seoData.metaTitle = value;
    if (key === '_yoast_wpseo_metadesc') seoData.metaDescription = value;
    if (key === '_yoast_wpseo_focuskw') seoData.metaKeywords = value;
  });

  return seoData;
}

// Extract featured image ID from WordPress post meta
function extractFeaturedImageId(postmeta) {
  if (!postmeta) return null;

  const metaArray = Array.isArray(postmeta) ? postmeta : [postmeta];

  for (const meta of metaArray) {
    if (meta.meta_key === '_thumbnail_id') {
      return meta.meta_value;
    }
  }

  return null;
}

// Extract reading time from WordPress post meta
function extractReadingTime(postmeta) {
  if (!postmeta) return 5; // Default 5 minutes

  const metaArray = Array.isArray(postmeta) ? postmeta : [postmeta];

  for (const meta of metaArray) {
    if (meta.meta_key === '_yoast_wpseo_estimated-reading-time-minutes') {
      const time = parseInt(meta.meta_value);
      return isNaN(time) ? 5 : time;
    }
  }

  return 5; // Default 5 minutes
}

// Note: htmlToBlocks function removed - now using htmlToStrapiBlocks from html-to-blocks.js

// Download image from URL
async function downloadImage(imageUrl, filename) {
  try {
    const response = await axios({
      method: 'get',
      url: imageUrl,
      responseType: 'arraybuffer'
    });

    // Use /tmp directory to avoid triggering Strapi's file watcher
    const tempPath = path.join('/tmp', 'strapi-import-temp', filename);

    // Create temp directory if it doesn't exist
    const tempDir = path.join('/tmp', 'strapi-import-temp');
    if (!fs.existsSync(tempDir)) {
      fs.mkdirSync(tempDir, { recursive: true });
    }

    fs.writeFileSync(tempPath, response.data);
    return tempPath;
  } catch (error) {
    console.error(`Failed to download image: ${imageUrl}`, error.message);
    return null;
  }
}

// Upload image to Strapi
async function uploadImageToStrapi(imagePath, originalName) {
  try {
    const formData = new FormData();
    formData.append('files', fs.createReadStream(imagePath), originalName);

    const response = await axios.post(
      `${STRAPI_URL}/api/upload`,
      formData,
      {
        headers: {
          ...formData.getHeaders(),
          Authorization: `Bearer ${STRAPI_API_TOKEN}`
        }
      }
    );

    // Clean up temp file
    fs.unlinkSync(imagePath);

    return response.data[0];
  } catch (error) {
    console.error('Failed to upload image to Strapi:', error.message);
    return null;
  }
}

// Get or create author
async function getOrCreateAuthor(authorName) {
  try {
    // Check if author exists
    const response = await axios.get(
      `${STRAPI_URL}/api/authors?filters[name][$eq]=${authorName}`,
      {
        headers: {
          Authorization: `Bearer ${STRAPI_API_TOKEN}`
        }
      }
    );

    if (response.data.data.length > 0) {
      return response.data.data[0].id;
    }

    // Create new author
    const createResponse = await axios.post(
      `${STRAPI_URL}/api/authors`,
      {
        data: {
          name: authorName
        }
      },
      {
        headers: {
          Authorization: `Bearer ${STRAPI_API_TOKEN}`,
          'Content-Type': 'application/json'
        }
      }
    );

    return createResponse.data.data.id;
  } catch (error) {
    console.error('Failed to get/create author:', error.message);
    return null;
  }
}

// Get or create category
async function getOrCreateCategory(categoryName) {
  try {
    // Check if category exists
    const response = await axios.get(
      `${STRAPI_URL}/api/categories?filters[name][$eq]=${encodeURIComponent(categoryName)}`,
      {
        headers: {
          Authorization: `Bearer ${STRAPI_API_TOKEN}`
        }
      }
    );

    if (response.data.data.length > 0) {
      return response.data.data[0].id;
    }

    // Create new category
    const createResponse = await axios.post(
      `${STRAPI_URL}/api/categories`,
      {
        data: {
          name: categoryName
        }
      },
      {
        headers: {
          Authorization: `Bearer ${STRAPI_API_TOKEN}`,
          'Content-Type': 'application/json'
        }
      }
    );

    return createResponse.data.data.id;
  } catch (error) {
    console.error('Failed to get/create category:', error.message);
    return null;
  }
}

// Cache for uploaded images (URL -> Strapi media ID)
const uploadedImagesCache = {};

// Transform WordPress post to Strapi blog format
async function transformPost(wpPost, index, total, attachmentMap) {
  console.log(`\n🔄 Processing (${index + 1}/${total}): ${wpPost.title}`);

  const seoData = extractSEOData(wpPost.postmeta);
  const readingTime = extractReadingTime(wpPost.postmeta);

  // Try different possible content fields
  let content = wpPost['encoded'] || wpPost.description || '';

  // Handle xml2js object/array structure
  if (typeof content === 'object') {
    // If it's an array, join or take first element
    if (Array.isArray(content)) {
      content = content.filter(c => c && c.trim()).join('\n');
    }
    // Try to extract string from xml2js object with _ key
    else if (content._) {
      content = content._;
    } else if (typeof content['_'] !== 'undefined') {
      content = content['_'];
    } else {
      // If it's still an object, try to stringify and extract
      const contentStr = JSON.stringify(content);
      content = contentStr !== '{}' ? contentStr : '';
    }
  }

  // Final fallback - ensure it's a string
  if (typeof content !== 'string') {
    content = String(content || '');
  }

  // Clean up if content is empty or just whitespace
  content = content.trim();

  // Get author
  const authorName = wpPost.creator || 'Admin';
  const authorId = await getOrCreateAuthor(authorName);

  // Get categories
  const categoryIds = [];
  if (wpPost.category) {
    const categories = Array.isArray(wpPost.category) ? wpPost.category : [wpPost.category];
    for (const cat of categories) {
      if (cat && cat._ && cat.domain === 'category') {
        const catId = await getOrCreateCategory(cat._);
        if (catId) categoryIds.push(catId);
      }
    }
  }

  // Handle featured image
  let featuredImageId = null;
  const thumbnailId = extractFeaturedImageId(wpPost.postmeta);
  if (thumbnailId && attachmentMap[thumbnailId]) {
    const imageUrl = attachmentMap[thumbnailId];

    // Check cache first
    if (uploadedImagesCache[imageUrl]) {
      featuredImageId = uploadedImagesCache[imageUrl];
      console.log(`   📎 Using cached image for ${wpPost.title}`);
    } else {
      console.log(`   📥 Downloading featured image: ${imageUrl}`);
      const filename = path.basename(imageUrl);
      const localPath = await downloadImage(imageUrl, filename);

      if (localPath) {
        console.log(`   📤 Uploading to Strapi...`);
        const uploadedImage = await uploadImageToStrapi(localPath, filename);
        if (uploadedImage) {
          featuredImageId = uploadedImage.id;
          uploadedImagesCache[imageUrl] = featuredImageId;
          console.log(`   ✅ Image uploaded successfully`);
        }
      }
    }
  }

  // Convert HTML content to Strapi blocks with proper formatting
  const contentBlocks = htmlToStrapiBlocks(content);

  // Create excerpt from first 500 chars
  const plainExcerpt = content.replace(/<[^>]+>/g, '').substring(0, 500).trim();
  const excerptBlocks = plainExcerpt ? [{
    type: 'paragraph',
    children: [{ type: 'text', text: plainExcerpt }]
  }] : contentBlocks.slice(0, 2); // Use first 2 blocks if no excerpt

  // Create a simple section from the content
  // Since sections is required, we'll create one section with the blog content
  const sections = [
    {
      title: wpPost.title || 'Content',
      description: contentBlocks
    }
  ];

  const strapiPost = {
    title: wpPost.title || 'Untitled',
    slug: wpPost.post_name || 'untitled-' + Date.now(),
    description: excerptBlocks, // Short excerpt for description
    isPublished: wpPost.status === 'publish',
    readTime: readingTime,
    author: authorId,
    categories: categoryIds,
    sections: sections,
    seo: {
      metaTitle: seoData.metaTitle || wpPost.title || 'Untitled',
      metaDescription: seoData.metaDescription || '',
      metaKeywords: seoData.metaKeywords || '',
      schemaMarkup: {
        "@context": "https://schema.org",
        "@type": "BlogPosting",
        "headline": wpPost.title || 'Untitled',
        "datePublished": wpPost.post_date,
        "dateModified": wpPost.post_modified || wpPost.post_date
      }
    }
  };

  // Add featured image if available
  if (featuredImageId) {
    strapiPost.featuredImage = featuredImageId;
  }

  return strapiPost;
}

// Check if blog with slug already exists
async function blogExists(slug) {
  try {
    const response = await axios.get(
      `${STRAPI_URL}/api/blogs`,
      {
        params: {
          'filters[slug][$eq]': slug,
        },
        headers: {
          Authorization: `Bearer ${STRAPI_API_TOKEN}`,
        },
      }
    );
    return response.data.data.length > 0;
  } catch (error) {
    return false;
  }
}

// Import post to Strapi
async function importPostToStrapi(strapiPost) {
  try {
    // Check if blog with this slug already exists
    const exists = await blogExists(strapiPost.slug);
    if (exists) {
      console.log(`⏭️  Skipping duplicate: ${strapiPost.title} (slug: ${strapiPost.slug})`);
      return { skipped: true };
    }

    const response = await axios.post(
      `${STRAPI_URL}/api/blogs`,
      {
        data: strapiPost
      },
      {
        headers: {
          Authorization: `Bearer ${STRAPI_API_TOKEN}`,
          'Content-Type': 'application/json'
        }
      }
    );

    return response.data;
  } catch (error) {
    console.error('Failed to import post:', error.response?.data || error.message);
    return null;
  }
}

// Main import function
async function main() {
  try {
    console.log('🚀 Starting WordPress to Strapi migration...\n');

    if (!STRAPI_API_TOKEN) {
      console.error('❌ ERROR: STRAPI_API_TOKEN not set!');
      console.log('\n📝 To generate an API token:');
      console.log('1. Go to Strapi admin: http://localhost:1337/admin');
      console.log('2. Settings → API Tokens → Create new API Token');
      console.log('3. Name: "WordPress Import", Type: "Full access"');
      console.log('4. Copy the token and set: export STRAPI_API_TOKEN="your-token"');
      console.log('5. Run this script again\n');
      process.exit(1);
    }

    // Read and parse XML
    const items = await readWordPressXML();
    const blogPosts = filterBlogPosts(items);
    const attachmentMap = buildAttachmentMap(items);

    console.log(`✅ Found ${blogPosts.length} published blog posts to import\n`);

    let successCount = 0;
    let failCount = 0;
    let skippedCount = 0;

    // Import each post
    for (let i = 0; i < blogPosts.length; i++) {
      const wpPost = blogPosts[i];

      try {
        const strapiPost = await transformPost(wpPost, i, blogPosts.length, attachmentMap);
        const result = await importPostToStrapi(strapiPost);

        if (result && result.skipped) {
          skippedCount++;
        } else if (result) {
          console.log(`✅ Successfully imported: ${wpPost.title}`);
          successCount++;
        } else {
          console.log(`❌ Failed to import: ${wpPost.title}`);
          failCount++;
        }

        // Add delay to avoid overwhelming Strapi server
        await new Promise(resolve => setTimeout(resolve, 2000));

      } catch (error) {
        console.error(`❌ Error processing ${wpPost.title}:`, error.message);
        failCount++;
      }
    }

    console.log('\n✅ Import complete!');
    console.log(`📊 Success: ${successCount}, Skipped (duplicates): ${skippedCount}, Failed: ${failCount}, Total: ${blogPosts.length}`);

  } catch (error) {
    console.error('❌ Fatal error:', error);
    process.exit(1);
  }
}

// Run the script
main();
