# zebulonzang.com

This repository holds the website zebulonzang.com. The site used to run on WordPress at HostGator. Now it's a set of plain web pages that GitHub hosts for free through **GitHub Pages**.

**Anything you change in this repository goes live on the website about a minute later.**

## Where things are

| What | Where |
|---|---|
| Home page | `index.html` |
| A page or project | its own folder holding an `index.html`: `about/index.html`, `paperweight-biennale-v/index.html`, and so on. The folder name is the web address: `zebulonzang.com/about/` |
| Category listings (Art, Film, MCAS, ...) | `category/<name>/index.html`. Longer lists continue in `category/<name>/page/2/`, `page/3/`, ... |
| Images and video files | `wp-content/uploads/<year>/<month>/` |
| Fonts, layout and styling | `wp-content/themes/ScreenThemeResFree/` |
| Black intro screen with the video | `splash/`. See [The intro screen](#the-intro-screen) |
| "Page not found" page | `404.html` |
| The editor | `editor/`. `editor/post-template.html` is the design new projects are built from. `editor/projects.json` is the editor's list of projects. The editor keeps it up to date |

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

## Updating the site: use the editor

Go to **zebulonzang.com/editor/**. It starts with two choices:

- **Add a new project**: a new show, a finished film, a publication.
- **Change something that's already there**: this opens the list of pages (About) and every project, newest first, with a search box. Click **Edit** next to the one you want. You can change the title, categories, text, captions, images and cover.
  - **To delete a project:** open it with **Edit**, scroll to the bottom and click **Delete this project**. To make sure it isn't a slip, it asks you to type DELETE.

After saving, click **Keep editing** to make more changes to the same page.

### Building a page

1. Type a title. The web address fills itself in.
2. Pick where the project should appear: Art, Film, Paperweight Biennale, and so on.
3. Build the page from blocks, in any order. New blocks go at the bottom. To put one in the middle, click **＋ Add here** between two blocks. To move a block, drag it by its ⠿ handle or use the ↑ ↓ buttons.
   - **Text**: put it above or below anything. Select some words and click **B** (bold), **I** (italics) or **Link**. Web addresses and email addresses become links by themselves.
   - **Images (one under another)**: each image at full width. Click **+ Add a caption** to write one under it. Click **+ Add a description** to describe the picture for people who can't see it. Screen readers and search engines use the description.
   - **Slideshow**: several images in one spot that fade from one to the next every 4 seconds, with arrows, like on *Muses and Knick Knacks*. Choose a **shape**: Wide (8:5), Square, Tall (4:5, good for portrait artworks), or Whole images (nothing cropped, white edges where needed). Drag the small pictures to change their order, and click × to remove one.
   - **Vimeo / YouTube video**: paste the link.
   - **Kept as it is**: older pages have a few parts the editor can't take apart, such as galleries and special layouts. They show as grey boxes and stay exactly as they were. You can move them or remove them, but not change what's inside.
4. You can drag images from your computer anywhere onto the page. Use JPG, PNG, GIF or WebP. **iPhone photos** are often in Apple's HEIC format, which most browsers can't open. If the editor says so, save the photo as a JPG first. To make the iPhone take JPGs from now on: **Settings → Camera → Formats → Most Compatible**.
5. Click **Preview** to see how it will look, then **Publish** (or **Save changes** when editing).

### The cover image

The cover image is the picture shown in the category grid. Every cover in a category is the same size: Film 1024×576, Publications 768×1024, everything else 1024×683.

- At first the editor uses the first image on the page, or the video's picture.
- **Choose from this page** or **Upload a different image** to pick another one.
- **Click on the picture** to choose what the crop centres on, for example a face. The small previews show exactly how each tile will look.
- For logos, choose **Show the whole image, with white edges**, so nothing gets cut off.

Tick **Also show this project in the big slideshow on the homepage** to put it on the front page. Untick it later to take it off.

### Nothing gets lost

The editor saves your work in the browser as you type. If the tab closes or the computer restarts before you publish, open the editor again. It offers to **bring back** your unfinished work.

### What publishing does

The editor shrinks the images, builds the page in the site's design, and puts the project at the top of each category grid and in the **Recent Posts** lists. It also adds the project to the homepage slideshow if you ticked that box, and links the next/previous arrows. Everything goes up as one change, and the project is live about a minute later. On GitHub, every change can be undone from the history.

### The access key

The first time you use the editor on a computer, it asks for a **GitHub access key** and shows you how to make one, which takes about two minutes. The key is saved only in that browser. Click **Disconnect this computer** at the bottom of the editor to remove it.

## The intro screen

Visitors see the black screen with the video and the "Zebulon Zang" button once per browser visit. It's controlled by `splash/splash.js`, and the video is `splash/splash.mp4`.

- **To change the video:** replace `splash/splash.mp4` with a new file of the same name. Keep it under about 30 MB so it loads quickly.
- **To turn the intro off:** delete everything in `splash/splash.js` and commit. The file has to stay, but it can be empty.

## Settings to leave alone

- **The repository name** (`zzang-12345.github.io`) has to stay exactly as it is. If it changes, the site's images and styling break.
- **The custom domain** is set under **Settings → Pages**. If you change it or remove it there, the site stops showing up at zebulonzang.com.
- **The `.nojekyll` file** tells GitHub to publish the files exactly as they are. Don't delete it.
