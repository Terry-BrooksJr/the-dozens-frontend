/**
 * API Client for The Dozens REST API (v2.0.0)
 * Handles all communication with the backend Django API.
 *
 * Resource routes live under /api/v2.0.0/; account routes under /auth/;
 * GraphQL at /graphql/. The pre-v2.0.0 routes still answer but are
 * deprecated (Deprecation: true header), so nothing here uses them.
 * Contract: https://api.yo-momma.io/api/schema/ (Swagger: /api/swagger/)
 */

/**
 * Error thrown for any non-2xx response.
 * `status` is the HTTP status; `data` is the parsed JSON body (or null),
 * e.g. {"status": "FAILED", "errors": {...}} from POST /reports/.
 * `retryAfter` is the Retry-After header in seconds (set on a 429), or null.
 */
class DozensAPIError extends Error {
    constructor(status, statusText, data, retryAfter = null) {
        super(data?.detail || `API Error: ${status} ${statusText}`);
        this.name = 'DozensAPIError';
        this.status = status;
        this.data = data;
        this.retryAfter = retryAfter;
    }
}

/**
 * The API base URL: the page's <meta name="api-base-url"> if present,
 * otherwise the production API. docker-entrypoint.sh rewrites both at
 * container start from $API_BASE_URL.
 */
function resolveAPIBaseURL() {
    const fallback = 'https://api.yo-momma.io';
    if (typeof document === 'undefined') return fallback;
    const meta = document.querySelector('meta[name="api-base-url"]');
    return meta?.content || fallback;
}

class DozensAPIClient {
    constructor(baseURL = resolveAPIBaseURL()) {
        this.baseURL = baseURL.replace(/\/+$/, '');
        this.apiURL = `${this.baseURL}/api/v2.0.0`;
    }

    /**
     * Generic fetch wrapper with error handling.
     * Content-Type is only sent with a body: on a GET it would turn a simple
     * CORS request into one that needs a preflight OPTIONS round trip.
     * Resolves to the parsed JSON body, or null for 204 No Content.
     */
    async _fetch(url, { headers = {}, body, ...options } = {}) {
        const requestHeaders = { Accept: 'application/json', ...headers };
        if (body !== undefined) {
            requestHeaders['Content-Type'] = 'application/json';
        }

        try {
            const response = await fetch(url, {
                ...options,
                headers: requestHeaders,
                body: body === undefined ? undefined : JSON.stringify(body)
            });

            const text = await response.text();
            let data = null;
            if (text) {
                try {
                    data = JSON.parse(text);
                } catch {
                    data = null;
                }
            }

            if (!response.ok) {
                // Cross-origin, the browser shows Retry-After only because the
                // API lists it in Access-Control-Expose-Headers.
                const retryAfter = Number.parseInt(response.headers.get('Retry-After'), 10);
                throw new DozensAPIError(
                    response.status,
                    response.statusText,
                    data,
                    Number.isNaN(retryAfter) ? null : retryAfter
                );
            }
            return data;
        } catch (error) {
            console.error('API Request failed:', error);
            throw error;
        }
    }

    /**
     * Build "?a=1&b=2" from an object, skipping undefined, null and '' values.
     */
    _query(params = {}) {
        const query = new URLSearchParams();
        Object.entries(params).forEach(([key, value]) => {
            if (value !== undefined && value !== null && value !== '') {
                query.append(key, String(value));
            }
        });
        const encoded = query.toString();
        return encoded ? `?${encoded}` : '';
    }

    _auth(token) {
        return { Authorization: `Token ${token}` };
    }

    // -------------------------------------------------------------------------
    // Insults (public reads)
    // -------------------------------------------------------------------------

    /**
     * Get one random active insult.
     * @param {{category?: string, nsfw?: boolean}} filters
     *   category: key (e.g. "P") or name (e.g. "poor"), case-insensitive.
     *   nsfw: true = explicit only, false = clean only, omit = both.
     */
    async getRandomInsult(filters = {}) {
        return this._fetch(`${this.apiURL}/insults/random/${this._query(filters)}`);
    }

    /**
     * Get a page of active insults (10 per page).
     * @param {{category?: string, nsfw?: boolean, page?: number}} filters
     */
    async getAllInsults(filters = {}) {
        return this._fetch(`${this.apiURL}/insults/${this._query(filters)}`);
    }

    /**
     * Get a page of insults in one category.
     * @param {string} category key or name, case-insensitive
     * @param {{nsfw?: boolean, page?: number}} filters
     */
    async getInsultsByCategory(category, filters = {}) {
        const name = encodeURIComponent(category);
        return this._fetch(`${this.apiURL}/categories/${name}/insults/${this._query(filters)}`);
    }

    /**
     * Get one insult by reference ID (e.g. "SNORT_OTMx").
     * Only active insults are public; pass a token to also see your own.
     */
    async getInsult(referenceId, token) {
        const id = encodeURIComponent(referenceId);
        return this._fetch(`${this.apiURL}/insults/${id}/`, {
            headers: token ? this._auth(token) : {}
        });
    }

    /**
     * Get all categories, grouped by theme.
     */
    async getCategories() {
        return this._fetch(`${this.apiURL}/categories/`);
    }

    /**
     * Get a page of active insult reference IDs (10 per page).
     * @param {{search?: string, page?: number}} params
     *   search: only IDs containing this text, case-insensitive.
     */
    async getReferenceIds(params = {}) {
        return this._fetch(`${this.apiURL}/insults/reference-ids/${this._query(params)}`);
    }

    /**
     * Report a joke for moderator review. Resolves to
     * {"status": "SUCCESS", "github_url": "..."} (201).
     */
    async reportJoke(data) {
        return this._fetch(`${this.apiURL}/reports/`, {
            method: 'POST',
            body: data
        });
    }

    // -------------------------------------------------------------------------
    // Insults (token required)
    // -------------------------------------------------------------------------

    /**
     * Submit a new insult. It starts as "Pending - New" until a moderator
     * approves it. Content must follow the "Yo momma ... so ..." format.
     */
    async createInsult(data, token) {
        return this._fetch(`${this.apiURL}/insults/`, {
            method: 'POST',
            headers: this._auth(token),
            body: data
        });
    }

    /**
     * Get a page of your own submissions, whatever their status.
     */
    async getMyInsults(token, filters = {}) {
        return this._fetch(`${this.apiURL}/insults/me/${this._query(filters)}`, {
            headers: this._auth(token)
        });
    }

    /**
     * Replace an insult you own (PUT). Editing an active insult sends it
     * back to review; a pending/flagged/rejected/removed one returns 409.
     */
    async updateInsult(referenceId, data, token) {
        return this._fetch(`${this.apiURL}/insults/${encodeURIComponent(referenceId)}/`, {
            method: 'PUT',
            headers: this._auth(token),
            body: data
        });
    }

    /**
     * Update only the given fields of an insult you own (PATCH).
     */
    async patchInsult(referenceId, data, token) {
        return this._fetch(`${this.apiURL}/insults/${encodeURIComponent(referenceId)}/`, {
            method: 'PATCH',
            headers: this._auth(token),
            body: data
        });
    }

    /**
     * Delete an insult you own. Resolves to null (204 No Content).
     */
    async deleteInsult(referenceId, token) {
        return this._fetch(`${this.apiURL}/insults/${encodeURIComponent(referenceId)}/`, {
            method: 'DELETE',
            headers: this._auth(token)
        });
    }

    // -------------------------------------------------------------------------
    // Accounts
    // -------------------------------------------------------------------------

    /**
     * Register an account. Resolves to {id, username, email} (201).
     */
    async register(email, username, password) {
        return this._fetch(`${this.baseURL}/auth/users/`, {
            method: 'POST',
            body: { email, username, password }
        });
    }

    /**
     * Log in. Resolves to {"auth_token": "..."}.
     */
    async login(username, password) {
        return this._fetch(`${this.baseURL}/auth/token/login/`, {
            method: 'POST',
            body: { username, password }
        });
    }

    /**
     * Log out by deleting the token. Resolves to null (204 No Content).
     */
    async logout(token) {
        return this._fetch(`${this.baseURL}/auth/token/logout/`, {
            method: 'POST',
            headers: this._auth(token)
        });
    }

    // -------------------------------------------------------------------------
    // GraphQL (read-only)
    // -------------------------------------------------------------------------

    /**
     * Run a GraphQL query, e.g.
     *   graphqlQuery('query($c: String!) { randomInsult(category: $c) { content } }', { c: 'P' })
     * insultsByCategory/randomInsult take the category key ("P"), not the name.
     */
    async graphqlQuery(query, variables = {}) {
        return this._fetch(`${this.baseURL}/graphql/`, {
            method: 'POST',
            body: { query, variables }
        });
    }
}

// Create global instance (browser)
if (typeof window !== 'undefined') {
    window.dozensAPI = new DozensAPIClient();
    window.DozensAPIError = DozensAPIError;
}

// Export for module usage
if (typeof module !== 'undefined' && module.exports) {
    module.exports = DozensAPIClient;
    module.exports.DozensAPIError = DozensAPIError;
}
