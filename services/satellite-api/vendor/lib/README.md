`libexpat.so.1` is Expat 2.11.0 (MIT licence, https://libexpat.github.io/),
taken from the conda-forge `libexpat` package. rasterio's bundled GDAL links
against it, and Vercel's Python runtime image does not ship it. `main.py`
loads this copy only when the system has none, so Docker and the Codespace
keep using their own.
