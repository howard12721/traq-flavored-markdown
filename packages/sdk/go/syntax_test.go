package markdown

import "testing"

func TestBinarySyntaxUsesPreorderIDs(t *testing.T) {
	// The second node has one prefix marker. The definition is detached.
	raw := []byte{
		0,
		1, 1, 2, 3, 1, 2, 1, 0, 2, 2, 2, '>', ' ',
		1, 5, 1, 4, 5,
	}
	facts, err := readSyntax(raw, 2)
	if err != nil {
		t.Fatal(err)
	}

	if facts.Nodes[0] != nil || facts.Nodes[1] == nil || len(facts.Nodes[1].Markers) != 1 {
		t.Fatalf("wrong source alignment: %+v", facts)
	}

	prefix := facts.Nodes[1].Markers[0]
	if prefix.Kind != SyntaxMarkerKindPrefix || *prefix.Columns.Value != 2 || *prefix.Text.Value != "> " {
		t.Fatalf("invalid prefix: %+v", prefix)
	}

	if len(facts.Detached) != 1 || facts.Detached[0].Kind != SyntaxMarkerKindDefinition {
		t.Fatal(facts.Detached)
	}

	for i := range len(raw) {
		if _, err := readSyntax(raw[:i], 2); err == nil {
			t.Fatalf("accepted truncation at %d", i)
		}
	}
}

func TestBinarySyntaxRejectsInvalidFields(t *testing.T) {
	for _, raw := range [][]byte{
		{2, 0},
		{0, 1, 6, 0},
		{0, 0x80, 0},
		{0, 0xff, 0xff, 0xff, 0xff, 0x10},
		{0, 1, 2, 0, 1, 1, 0xff},
		{0, 0, 0},
	} {
		if _, err := readSyntax(raw, 1); err == nil {
			t.Fatalf("accepted invalid syntax %x", raw)
		}
	}
}
