# The Dozens - Frontend

Static frontend for The Dozens Yo' Mama Jokes API. This project provides a clean separation between the frontend presentation layer and the Django REST API backend.

## 🏗️ Project Structure

```
the-dozens-frontend/
├── index.html              # Main homepage
├── assets/                 # Static media files
│   ├── images/
│   ├── videos/
│   └── icons/
├── css/
│   └── styles.css         # Main stylesheet
├── js/
│   ├── api-client.js      # API communication layer (REST v2.0.0 + GraphQL)
│   ├── component-loader.js # HTML component loader
│   ├── report-joke.js     # "Report a Joke" form (autocomplete, validation)
│   └── scripts.js         # Main application logic
├── fonts/                 # Custom web fonts
├── includes/              # HTML component includes
│   ├── history-modal.html
│   ├── joke-reporting-form.html
│   └── getting-started.html   # "Get Started" API guide modal
├── package.json           # Node.js build tools
└── README.md             # This file
```

## 🚀 Quick Start

### Prerequisites

- Node.js 16+ (optional, for build tools)
- The Dozens API, live at `https://api.yo-momma.io` (or your own instance)

### Development Setup

1. **Clone/Navigate to frontend directory:**
   ```bash
   cd the-dozens-frontend
   ```

2. **Install dependencies (optional):**
   ```bash
   npm install
   ```

3. **Start development server:**
   ```bash
   npm run dev
   ```

   Or serve directly with any static file server:
   ```bash
   python -m http.server 3000
   # or
   npx serve . -p 3000
   ```

4. **Access the site:**
   Open `http://localhost:3000` in your browser

### Production Build

```bash
npm run build
```

This will:
- Minify JavaScript files
- Minify CSS files
- Generate source maps for debugging

## 🔧 Configuration

### API Base URL

`js/api-client.js` reads the API base URL from the page's meta tag, and falls
back to `https://api.yo-momma.io` when a page has none:

```html
<meta name="api-base-url" content="https://your-api-domain.com">
```

Or pass it to the `DozensAPIClient` constructor:

```javascript
const api = new DozensAPIClient('https://your-api-domain.com');
```

### Docker: `API_BASE_URL`

In the Docker image you don't edit files. Set `API_BASE_URL` and
`docker-entrypoint.sh` rewrites every `https://api.yo-momma.io` in `index.html`,
`403.html`, `500.html`, `js/api-client.js` and `includes/getting-started.html`
(meta tags, API menu links and the Get Started docs) when the container starts:

```bash
docker run -e API_BASE_URL=https://staging-api.example.com -p 8080:80 the-dozens-frontend
```

The script logs `[OK]` per file, and `[WARN]` if a file contains neither URL.

## 📦 Dependencies

### External CDN Dependencies

- **Bootstrap 5.3.2** - UI framework
- **UIKit 3.17.4** - Additional UI components
- **jQuery 3.6.1** - DOM manipulation
- **FontAwesome** - Icons
- **GSAP 3.13.0** - Animations
- **Animate.css** - CSS animations

### Optional Build Tools

- **serve** - Development server
- **terser** - JavaScript minification
- **clean-css-cli** - CSS minification

## 🌐 API Integration

The frontend talks to the Django REST API through the `DozensAPIClient` class
(a global instance is available as `window.dozensAPI`). It targets the versioned
**v2.0.0** routes; the older unversioned routes are deprecated and not used.
The full contract is the OpenAPI schema: [Swagger UI](https://api.yo-momma.io/api/swagger/)
· [ReDoc](https://api.yo-momma.io/api/redoc/) · [schema](https://api.yo-momma.io/api/schema/).

```javascript
// Random clean joke from the "poor" category (key "P" or name "poor")
const joke = await dozensAPI.getRandomInsult({ category: 'P', nsfw: false });
// → { content, reference_id, category, nsfw, status, added, by }

// Categories grouped by theme
const { results: themes } = await dozensAPI.getCategories();

// Report a joke for review
await dozensAPI.reportJoke({
    insult_reference_id: 'CHUCKLE_Nzkw',
    review_type: 'RE',            // RE, RC, RX-Q, RX-D or RX-M (see below)
    anonymous: true,
    rationale_for_review: 'This joke is explicit and should be marked NSFW so it stays out of clean results.'
});
// → { status: 'SUCCESS', github_url: 'https://github.com/...' }
```

### Available API Methods

| Method | Request | Auth |
|--------|---------|------|
| `getRandomInsult({category, nsfw})` | `GET /api/v2.0.0/insults/random/` | — |
| `getAllInsults({category, nsfw, page})` | `GET /api/v2.0.0/insults/` (10 per page) | — |
| `getInsultsByCategory(category, {nsfw, page})` | `GET /api/v2.0.0/categories/{category}/insults/` | — |
| `getInsult(referenceId, token?)` | `GET /api/v2.0.0/insults/{reference_id}/` | optional (see your own pending jokes) |
| `getCategories()` | `GET /api/v2.0.0/categories/` | — |
| `getReferenceIds({search, page})` | `GET /api/v2.0.0/insults/reference-ids/` | — |
| `reportJoke(data)` | `POST /api/v2.0.0/reports/` | — |
| `createInsult(data, token)` | `POST /api/v2.0.0/insults/` | token |
| `getMyInsults(token, {page})` | `GET /api/v2.0.0/insults/me/` | token |
| `updateInsult(referenceId, data, token)` | `PUT /api/v2.0.0/insults/{reference_id}/` | token (owner) |
| `patchInsult(referenceId, data, token)` | `PATCH /api/v2.0.0/insults/{reference_id}/` | token (owner) |
| `deleteInsult(referenceId, token)` | `DELETE /api/v2.0.0/insults/{reference_id}/` | token (owner) |
| `register(email, username, password)` | `POST /auth/users/` | — |
| `login(username, password)` | `POST /auth/token/login/` → `{auth_token}` | — |
| `logout(token)` | `POST /auth/token/logout/` | token |
| `graphqlQuery(query, variables)` | `POST /graphql/` (read-only) | — |

- `category` takes a key (`P`) or a name (`poor`), case-insensitive; an unknown one returns `400`.
- `nsfw`: `true` = explicit only, `false` = clean only, omit for both.
- Report `review_type`: `RE` reclassify (NSFW flag), `RC` recategorize, `RX-Q` remove (quality),
  `RX-D` remove (duplicate), `RX-M` remove (malicious). `rationale_for_review` needs 70+ characters;
  non-anonymous reports need `reporter_first_name` and `reporter_last_name`.
- New and edited jokes go to moderation (`Pending - New`) before they're public.
- GraphQL's `randomInsult` and `insultsByCategory` take the category **key** (`P`), not the name.

### Errors

Every method returns a Promise of the parsed JSON body (`null` for `204 No Content`).
A non-2xx response rejects with a `DozensAPIError` carrying `status`, `data`
(the parsed error body) and `retryAfter` (seconds to wait, from the `Retry-After`
header on a `429`; otherwise `null`):

```javascript
try {
    await dozensAPI.reportJoke(payload);
} catch (error) {
    if (error.status === 400) console.log(error.data.errors);   // reasons, by field
    if (error.status === 429) console.log(`Rate limited; retry in ${error.retryAfter}s`);
}
```

### Rate limits

| Requests | Limit |
|----------|-------|
| Anonymous (counted by IP address) | 60 per minute |
| Signed in with a token (counted per user) | 120 per minute |
| Log in, sign-up, password reset and change (shared) | 5 per minute |
| Joke reports (each opens a GitHub issue) | 10 per hour |

Random jokes and reference-ID lookups aren't limited. GET responses are cached for
up to 10 minutes, and a cached response doesn't count. Over the limit, the API
returns `429` with `Retry-After`.

## 🎨 Customization

### Styling

Modify `css/styles.css` to customize the appearance. The project uses CSS custom properties:

```css
:root {
    --color-primary: #770071;
    --color-secondary: #bd00b4;
    --color-accent: #beda00;
    --color-white: #ffffff;
}
```

### Components

Add new HTML components in the `includes/` directory and load them using:

```javascript
ComponentLoader.loadComponent('./includes/new-component.html', 'target-id');
```

### JavaScript

Extend functionality by modifying `js/scripts.js` or adding new JavaScript files:

```javascript
// Add new functionality
class NewFeature {
    constructor() {
        this.init();
    }

    init() {
        // Feature initialization
    }
}

// Initialize on DOM ready
document.addEventListener('DOMContentLoaded', () => {
    new NewFeature();
});
```

## 🚀 Deployment

### Static Hosting (Recommended)

Deploy to any static hosting service:

1. **Netlify:**
   ```bash
   # Build and deploy
   npm run build
   # Drag/drop dist folder to Netlify
   ```

2. **Vercel:**
   ```bash
   npx vercel --prod
   ```

3. **GitHub Pages:**
   ```bash
   # Commit and push to gh-pages branch
   git checkout -b gh-pages
   git push origin gh-pages
   ```

4. **AWS S3 + CloudFront:**
   ```bash
   aws s3 sync . s3://your-bucket-name --delete
   ```

### CDN Configuration

For production, consider:

1. **Hosting assets on CDN** for better performance
2. **Enabling gzip compression** on your web server
3. **Setting appropriate cache headers** for static assets
4. **Using HTTP/2** for improved loading speeds

## 🔒 CORS Configuration

Ensure your Django API includes the frontend domain in CORS settings:

```python
# In Django settings.py
CORS_ALLOWED_ORIGINS = [
    "https://yo-momma.io",
    "http://localhost:3000",  # Development (npm run dev)
]
```

## 🛠️ Troubleshooting

### Common Issues

1. **API calls failing:**
   - Check if Django API is running
   - Verify CORS configuration
   - Check browser network tab for errors

2. **Components not loading:**
   - Ensure files exist in `includes/` directory
   - Check browser console for 404 errors
   - Verify component-loader.js is included

3. **Styles not applying:**
   - Check CSS file paths
   - Verify Bootstrap CSS is loading
   - Check for CSS syntax errors

### Debugging API calls

Failed requests are logged to the browser console as `API Request failed:` with
the `DozensAPIError` (status and response body). In the Network tab, a response
with a `Deprecation: true` header means something is still calling a pre-v2.0.0
route; its `Link` header names the replacement.

## 📝 Contributing

1. Fork the repository
2. Create a feature branch: `git checkout -b feature/new-feature`
3. Make your changes
4. Test thoroughly
5. Commit: `git commit -m "Add new feature"`
6. Push: `git push origin feature/new-feature`
7. Submit a pull request

## 📄 License

This project is licensed under the MIT License - see the LICENSE file for details.

## 🤝 Support

- **Documentation:** [API Documentation (ReDoc)](https://api.yo-momma.io/api/redoc/)
- **Issues:** [GitHub Issues](https://github.com/Terry-BrooksJr/the-dozens-frontend/issues)
- **Email:** terry@brooksjr.com

## 🔄 Migration from Django Templates

This frontend was extracted from Django templates. Key changes:

- ✅ Removed Django template tags (`{% %}`, `{{ }}`)
- ✅ Converted static file URLs to relative paths
- ✅ Replaced Django forms with JavaScript API calls
- ✅ Added API client for backend communication
- ✅ Implemented component loading system
- ✅ Updated Bootstrap modal syntax to v5
- ✅ Added build system for optimization

The API backend continues to run independently on Django.