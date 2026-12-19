# Push current branch to GitHub (origin) and Gitee (gitee). See docs/OPEN-SOURCE.md
$ErrorActionPreference = "Stop"
$branch = git rev-parse --abbrev-ref HEAD
if (-not (git remote get-url origin 2>$null)) {
  git remote add origin git@github.com:osgm/aima.git
}
if (-not (git remote get-url gitee 2>$null)) {
  git remote add gitee git@gitee.com:osgm/aima.git
}
Write-Host "Pushing branch $branch to origin and gitee..."
git push -u origin $branch
git push -u gitee $branch
Write-Host "Done."