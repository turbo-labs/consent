/**
 * Start PostHog once the store allows `category`, and keep it in step from
 * then on: nothing is initialised without consent (no cookies, pageviews or
 * exception capture), and a withdrawal opts out and resets the identity at
 * once (the store also deletes the category's cookies, and reloads the page
 * because PostHog has run). Returns a function that stops listening.
 */
export function loadPostHog(store, options) {
    if (typeof window === "undefined" || !options.token)
        return () => { };
    const { client, token } = options;
    const category = (options.category ?? "analytics");
    /** null until the first decision: a client initialised elsewhere is opted out if consent is missing. */
    let capturing = null;
    const onChange = () => {
        const state = store.get();
        if (!state.ready)
            return;
        const allowed = state.choice[category] === true;
        if (allowed) {
            if (capturing === true)
                return;
            if (client.__loaded)
                client.opt_in_capturing();
            else
                client.init(token, options.options);
            capturing = true;
            store.markLoaded(category);
            options.onStart?.(client);
        }
        else {
            if (capturing === false)
                return;
            if (client.__loaded) {
                client.opt_out_capturing();
                client.reset();
            }
            capturing = false;
        }
    };
    store.start();
    const unsubscribe = store.subscribe(onChange);
    onChange();
    return unsubscribe;
}
