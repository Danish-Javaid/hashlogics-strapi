// Delete all existing blogs from Strapi
require('dotenv').config();
const axios = require('axios');

const STRAPI_URL = process.env.STRAPI_URL || 'http://localhost:1337';
const STRAPI_API_TOKEN = process.env.STRAPI_API_TOKEN;

async function deleteAllBlogs() {
  try {
    console.log('🗑️  Deleting all existing blogs from Strapi...\n');

    if (!STRAPI_API_TOKEN) {
      console.error('❌ ERROR: STRAPI_API_TOKEN not set!');
      process.exit(1);
    }

    // Fetch all blogs
    let totalDeleted = 0;

    while (true) {
      // Always fetch page 1 because items shift up after deletion
      const response = await axios.get(`${STRAPI_URL}/api/blogs`, {
        params: {
          'pagination[page]': 1,
          'pagination[pageSize]': 100,
        },
        headers: {
          Authorization: `Bearer ${STRAPI_API_TOKEN}`,
        },
      });

      const blogs = response.data.data;

      if (blogs.length === 0) {
        break;
      }

      console.log(`📄 Found ${blogs.length} blogs, deleting batch...`);

      // Delete each blog
      for (const blog of blogs) {
        try {
          await axios.delete(
            `${STRAPI_URL}/api/blogs/${blog.documentId}`,
            {
              headers: {
                Authorization: `Bearer ${STRAPI_API_TOKEN}`,
              },
            }
          );
          console.log(`✅ Deleted: ${blog.title}`);
          totalDeleted++;
        } catch (error) {
          console.error(`❌ Failed to delete ${blog.title}:`, error.message);
        }
      }
    }

    console.log(`\n✅ Successfully deleted ${totalDeleted} blogs!`);

  } catch (error) {
    console.error('❌ Error:', error.response?.data || error.message);
    process.exit(1);
  }
}

deleteAllBlogs();
