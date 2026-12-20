#!/bin/bash

set -e

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

if [ -z "$1" ]; then
  echo -e "${RED}Error: Version number required${NC}"
  echo "Usage: ./scripts/release.sh <version>"
  echo "Example: ./scripts/release.sh v1.0.1"
  exit 1
fi

VERSION=$1

if [[ ! $VERSION =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  echo -e "${RED}Error: Invalid version format${NC}"
  echo "Version must be in format: vX.Y.Z (e.g., v1.0.1)"
  exit 1
fi

if ! command -v gh &> /dev/null; then
  echo -e "${RED}Error: GitHub CLI (gh) is not installed${NC}"
  exit 1
fi

if [[ -n $(git status -s) ]]; then
  echo -e "${RED}Error: You have uncommitted changes${NC}"
  git status -s
  exit 1
fi

if git rev-parse "$VERSION" >/dev/null 2>&1; then
  echo -e "${RED}Error: Tag $VERSION already exists${NC}"
  exit 1
fi

NPM_VERSION=${VERSION#v}
npm version "$NPM_VERSION" --no-git-tag-version

sed -i.bak "s/export const APP_VERSION = '.*';/export const APP_VERSION = '$NPM_VERSION';/" src/constants.js
rm -f src/constants.js.bak

git add package.json package-lock.json src/constants.js
git commit -m "chore: release $VERSION"
git tag "$VERSION" -a -m "Release $VERSION"

git push origin "$(git branch --show-current)"
git push origin "$VERSION"

RELEASE_URL=$(gh release create "$VERSION" \
  --title "SubSinker $VERSION" \
  --generate-notes)

echo -e "\n${GREEN}Release $VERSION completed: $RELEASE_URL${NC}\n"
