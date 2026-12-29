"""Serve only the packaged app files on the isolated test origin."""


def serve_app(page, asset, html=None):
    def respond(route):
        if route.request.url == "http://localhost/index.html":
            if html is None:
                return route.fulfill(path=asset)
            return route.fulfill(body=html, content_type="text/html; charset=utf-8")
        if route.request.url == "http://localhost/calendar-dates.js":
            return route.fulfill(path=asset.with_name("calendar-dates.js"))
        if route.request.url == "http://localhost/app.css":
            return route.fulfill(path=asset.with_name("app.css"), content_type="text/css")
        return route.abort()

    page.route("**/*", respond)
