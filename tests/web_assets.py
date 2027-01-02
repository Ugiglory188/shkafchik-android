"""Serve only the packaged app files on the isolated test origin."""


def serve_app(page, asset, html=None):
    def respond(route):
        if route.request.url == "http://localhost/index.html":
            if html is None:
                return route.fulfill(path=asset)
            return route.fulfill(body=html, content_type="text/html; charset=utf-8")
        if route.request.url == "http://localhost/brand-logo.png" and asset.with_name("brand-logo.png").exists():
            return route.fulfill(path=asset.with_name("brand-logo.png"), content_type="image/png")
        for script in ("calendar-dates.js", "calendar-series.js", "calendar.js", "reminders.js",
                       "photos.js", "folders.js", "home.js", "motion.js", "navigation.js",
                       "settings.js", "search.js", "editor.js", "formatting.js",
                       "trash.js", "backup.js", "storage.js", "paper.js", "text-tools.js", "content.js", "guide.js"):
            if route.request.url == "http://localhost/" + script:
                return route.fulfill(path=asset.with_name(script))
        if route.request.url == "http://localhost/app.css":
            return route.fulfill(path=asset.with_name("app.css"), content_type="text/css")
        return route.abort()

    page.route("**/*", respond)
