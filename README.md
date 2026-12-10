# Deploying on Vercel

This is a static website; it does not need a build step or environment variables.

1. Push this folder to a GitHub repository. Include `bank_codes.html`,
   `favicon.svg`, `bank_logos_atlas.svg`, and the `logos_64x64` folder.
2. In Vercel, choose **Add New Project** and import the repository.
3. Set the project root to the folder containing `vercel.json`, choose **Other**
   as the framework preset, and leave the build command empty.
4. Deploy. The root URL will open the bank-code page.
