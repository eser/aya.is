package files_test

import (
	"errors"
	"testing"

	"github.com/eser/aya.is/services/pkg/api/business/files"
)

func TestInvalidFiles(t *testing.T) {
	t.Parallel()

	service := files.NewService(nil)

	invalid := []string{
		"", "/file", "../index.html", "_site/../secret", "a//b", "a\\b", "_site/./script.js", "folder/",
	}
	for _, name := range invalid {
		change := files.Change{
			Domain:   "",
			Revision: 0,
			Action:   "save",
			Files:    files.Tree{name: {Content: "test", Binary: false}},
		}

		_, err := service.Save(t.Context(), "user", "example.org", change)
		if !errors.Is(err, files.ErrInvalid) {
			t.Errorf("accepted %q", name)
		}
	}

	change := files.Change{
		Domain:   "",
		Revision: 0,
		Action:   "publish",
		Files:    files.Tree{"_site/index.html": {Content: "test", Binary: false}},
	}

	_, err := service.Save(t.Context(), "user", "", change)
	if !errors.Is(err, files.ErrInvalid) {
		t.Fatal("publishing requires a domain")
	}
}
