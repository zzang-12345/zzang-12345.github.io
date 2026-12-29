/* Settings for the zebulonzang.com editor. Change things here, not in the other files. */
window.ZZ = window.ZZ || {};

ZZ.config = {
  owner: 'zzang-12345',
  repo: 'zzang-12345.github.io',
  branch: 'main',

  // Categories offered in the editor: [folder name under /category/, label].
  categories: [
    ['art', 'Art'], ['film', 'Film'], ['publications', 'Publications'], ['projects', 'Projects'],
    ['coquit', 'COQUIT'], ['paperweight-biennale', 'Paperweight Biennale'], ['mcas', 'MCAS'],
    ['single-sentence-publishing', 'Single Sentence Publishing'], ['other', 'Other']
  ],

  // Cover image size per category, so every tile in a grid matches. Keep in step with
  // build-tools/normalize_tiles.py.
  tileSizes: { film: [1024, 576], publications: [768, 1024] },
  tileDefault: [1024, 683],

  slide: [1920, 1200],     // slideshow images (8:5, like the site's existing slideshows)
  // Slideshow shapes. size = the saved image; width = how wide the slideshow shows on the page.
  slideShapes: {
    wide:   { size: [1920, 1200], fit: 'crop',    width: 960 },   // like the site's existing slideshows
    square: { size: [1440, 1440], fit: 'crop',    width: 720 },
    tall:   { size: [1200, 1500], fit: 'crop',    width: 640 },
    whole:  { size: [1920, 1200], fit: 'contain', width: 960 }
  },
  large: 2048,             // longest side of a full-size image
  medium: 1024,            // longest side of the copy shown on the page
  homeImage: 2560,         // longest side of a homepage slideshow image
  jpegQuality: 0.86,

  // Pages whose sidebar has a "Recent Posts" list.
  recentPostPages: ['work/index.html', 'curation/index.html', 'about/index.html'],
  recentPostsMax: 5,

  // Folder names a project may not use.
  reserved: /^(wp-content|wp-includes|category|author|page|editor|splash|feed|tag|\d{4}|404|index|about|work|curation)$/,

  indexPath: 'editor/projects.json',
  templatePath: 'editor/post-template.html'
};

ZZ.tileSize = function (cat) { return ZZ.config.tileSizes[cat] || ZZ.config.tileDefault; };
ZZ.sizeKey = function (s) { return s[0] + 'x' + s[1]; };
