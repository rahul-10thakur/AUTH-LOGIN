"""Exercise the running local API through curl and Swagger, then capture a redacted profile."""
import json
import os
import secrets
import subprocess
from zipfile import ZipFile, ZIP_DEFLATED
from pathlib import Path

from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[1]
BASE = "http://localhost:3000"


def operation(page, path):
    endpoint = page.locator(".opblock").filter(
        has=page.locator(".opblock-summary-path", has_text=path)
    )
    endpoint.locator(".opblock-summary-control").click()
    endpoint.get_by_role("button", name="Try it out").click()
    return endpoint


def execute(page, endpoint, path, status):
    with page.expect_response(lambda response: response.url == BASE + path) as pending:
        endpoint.get_by_role("button", name="Execute", exact=True).click()
    response = pending.value
    if response.status != status:
        raise RuntimeError(f"{path} returned {response.status}, expected {status}")
    return response


def main():
    email = input("Fresh test email you control: ").strip()
    password = secrets.token_urlsafe(28)
    subprocess.run(
        ["node", "scripts/check-live.js", email, "--password-stdin"],
        cwd=ROOT, input=password, text=True, check=True,
    )
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel=os.environ.get("A4_BROWSER_CHANNEL", "msedge"))
        try:
            page = browser.new_page(viewport={"width": 1150, "height": 1000})
            page.goto(BASE + "/docs/")
            login = operation(page, "/auth/login")
            login.locator("textarea").fill(json.dumps({"email": email, "password": password}))
            token = execute(page, login, "/auth/login", 200).json()["access_token"]
            login.locator(".opblock-summary-control").click()
            page.locator(".auth-wrapper button.authorize").click()
            dialog = page.locator(".dialog-ux")
            dialog.locator("input").fill(token)
            dialog.get_by_role("button", name="Apply credentials", exact=True).click()
            dialog.locator('button.btn-done').click()
            try:
                profile = operation(page, "/protected/profile")
                result = execute(page, profile, "/protected/profile", 200).json()
                if result.get("email") != email or not result.get("id"):
                    raise RuntimeError("Profile identity did not match the signed-in account.")
                live = profile.locator(".live-responses-table tbody tr").first
                live.wait_for()
                if live.locator(".response-col_status").inner_text().strip() != "200":
                    raise RuntimeError("Swagger did not render a successful response.")
                # Keep status and URL visible. Hide the entire curl and response bodies.
                screenshot = profile.screenshot(
                    style=" .curl-command, .request-snippets, .curl, .live-responses-table pre "
                          "{ visibility: hidden !important; }",
                    mask=[profile.locator(".curl-command, .request-snippets, .curl"),
                          live.locator(".highlight-code, pre")],
                )
            finally:
                logout = operation(page, "/auth/logout")
                execute(page, logout, "/auth/logout", 204)
        finally:
            browser.close()

    save_submission(screenshot)


def save_submission(screenshot):
    """Package only the reviewed project files, even when a local .env exists."""
    image = ROOT / "screenshots/protected-profile.png"
    image.write_bytes(screenshot)
    readme = (ROOT / "README.md").read_text(encoding="utf-8")
    start = readme.index("## Swagger screenshot")
    end = readme.index("## Existing PostgreSQL", start)
    readme = readme[:start] + (
        "## Swagger screenshot\n\n"
        "A live Swagger request returned HTTP 200 for the signed-in test account. "
        "The bearer header and response body are masked.\n\n"
        "![Successful protected profile request](screenshots/protected-profile.png)\n\n"
    ) + readme[end:]
    names = (
        ".dockerignore", ".env.example", ".gitignore", "Dockerfile", "Verify-Live.bat",
        "compose.yaml", "index.js", "openapi.json", "package.json", "package-lock.json",
        "test/api.test.js", "test/auth.test.js", "scripts/check-live.js",
        "scripts/capture_live.py", "screenshots/swagger-auth.png",
        "screenshots/protected-profile.png", "screenshots/README.txt",
    )
    output = ROOT / "AUTH-LOGIN-Verified.zip"
    temporary = output.with_suffix(".zip.tmp")
    with ZipFile(temporary, "w", ZIP_DEFLATED) as archive:
        archive.writestr("AUTH-LOGIN/README.md", readme)
        for name in names:
            archive.write(ROOT / name, "AUTH-LOGIN/" + name)
    temporary.replace(output)
    (ROOT / "README.md").write_text(readme, encoding="utf-8")
    print("Saved AUTH-LOGIN-Verified.zip with the live Swagger screenshot.")


if __name__ == "__main__":
    main()
