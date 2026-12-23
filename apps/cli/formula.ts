// Copyright 2023-present Eser Ozvataf and other contributors. All rights reserved. Apache-2.0 license.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import metadata from "./package.json" with { type: "json" };

const version = metadata.version;
const directory = process.argv[2];
if (!directory || !/^\d+\.\d+\.\d+$/.test(version))
  throw new Error("Expected archive directory and stable CLI version");

function platform(os: string, cpu: string) {
  const file = `aya-${os}-${cpu}.tar.gz`;
  const sha = createHash("sha256")
    .update(readFileSync(join(directory, file)))
    .digest("hex");
  return `    on_${cpu === "arm64" ? "arm" : "intel"} do
      url "https://github.com/eser/aya.is/releases/download/aya-cli-v${version}/${file}"
      sha256 "${sha}"
    end`;
}

console.log(`class Aya < Formula
  desc "Manage AYA profiles, files and custom sites"
  homepage "https://aya.is"
  version "${version}"
  license "Apache-2.0"

  on_macos do
${platform("darwin", "arm64")}
${platform("darwin", "x64")}
  end

  on_linux do
${platform("linux", "arm64")}
${platform("linux", "x64")}
  end

  def install
    bin.install "aya"
  end

  test do
    assert_equal version.to_s, shell_output("#{bin}/aya --version").strip
  end
end`);
