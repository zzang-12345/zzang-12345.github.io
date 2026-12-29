# zebulonzang.com

This repository holds the website zebulonzang.com. The site used to run on WordPress at HostGator. Now it's a set of plain web pages that GitHub hosts for free through **GitHub Pages**.

**Anything you change in this repository goes live on the website about a minute later.**

## Where things are

| What | Where |
|---|---|
| Home page | `index.html` |
| A page or post | its own folder holding an `index.html`: `about/index.html`, `paperweight-biennale-v/index.html`, and so on. The folder name is the web address: `zebulonzang.com/about/` |
| Category listings (Art, Film, MCAS, ...) | `category/<name>/index.html`. Longer lists continue in `category/<name>/page/2/`, `page/3/`, ... |
| Images and video files | `wp-content/uploads/<year>/<month>/` |
| Fonts, layout and styling | `wp-content/themes/ScreenThemeResFree/` |
| Black intro screen with the video | `splash/`. See [The intro screen](#the-intro-screen) |
| "Page not found" page | `404.html` |
| The post editor | `editor/`. `editor/post-template.html` is the design new posts are built from |

The `2019/`, `2020/` and other year folders, plus `author/` and `page/`, are older WordPress list pages. You can leave them alone.

## Changing text on a page

1. On github.com, open the page's `index.html`, for example `about/index.html`.
2. Click the **pencil** icon (Edit).
3. Press **Ctrl + F** to find the text you want to change, then edit it. Change only the words, not the `<tags>` around them.
4. Click **Commit changes**.

Check the website a minute or two later. If the change doesn't show up, refresh the page.

## Adding or replacing an image

1. Go into a folder under `wp-content/uploads/`, for example `wp-content/uploads/2027/01/`. To make a new folder, click **Add file → Upload files** and type the folder path in front of the file name.
2. Upload the image.
3. In the page's `index.html`, add the image like this:
   `<img src="/wp-content/uploads/2027/01/my-image.jpg" alt="short description">`

**Keep images small.** About 2560 pixels on the longest side and under 5 MB is plenty for the web. GitHub rejects any file over 100 MB, and the whole site has to stay under 1 GB (it's about 620 MB now).

## Adding a new project: use the editor

When there's something new to show, like a show, a finished film or a publication, go to **zebulonzang.com/editor/**. It's a simple form:

1. Type a title. The web address fills itself in.
2. Pick where the post should appear: Art, Film, Paperweight Biennale, and so on.
3. Build the page from blocks, in any order. Use the ↑ ↓ buttons to move them:
   - **Text**: put it above or below anything.
   - **Images (one under another)**: each image at full width, with an optional caption.
   - **Slideshow**: several images in one spot that fade from one to the next every 4 seconds, with arrows, like on *Muses and Knick Knacks*. The images are cropped to the same wide 8:5 shape.
   - **Vimeo / YouTube video**: paste the link.
4. Click **Preview** to see how it will look, then **Publish**.

Grid pictures are cropped from the middle to one fixed size per category: Film 1024×576, Publications 768×1024, everything else 1024×683. A project with only a video gets its grid picture from the video. The editor shrinks the images, builds the page in the site's design, and adds the post to the top of each category grid and to the **Recent Posts** lists. It publishes everything in one step, and the post is live about a minute later.

The first time you use the editor on a computer, it asks for a **GitHub access key** and shows you how to make one, which takes about two minutes. The key is saved only in that browser. Click **Disconnect this computer** at the bottom of the editor to remove it.

To fix a typo in a post after publishing, edit that post's `index.html` on GitHub (see [Changing text on a page](#changing-text-on-a-page)).

To remove a post, delete its folder on GitHub. Then remove its thumbnail block from the category page (the `<div class="item stalac_box">` … `</div>` that links to it) and its line in the Recent Posts lists.

## The intro screen

Visitors see the black screen with the video and the "Zebulon Zang" button once per browser visit. It's controlled by `splash/splash.js`, and the video is `splash/splash.mp4`.

- **To change the video:** replace `splash/splash.mp4` with a new file of the same name. Keep it under about 30 MB so it loads quickly.
- **To turn the intro off:** delete everything in `splash/splash.js` and commit. The file has to stay, but it can be empty.

## Settings to leave alone

- **The repository name** (`zzang-12345.github.io`) has to stay exactly as it is. If it changes, the site's images and styling break.
- **The custom domain** is set under **Settings → Pages**. If you change it or remove it there, the site stops showing up at zebulonzang.com.
- **The `.nojekyll` file** tells GitHub to publish the files exactly as they are. Don't delete it.
