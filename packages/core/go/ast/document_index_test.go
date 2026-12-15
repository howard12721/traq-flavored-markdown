package ast

import "testing"

func TestPreorderViews(t *testing.T) {
	raw := []byte(`{"source":"xy","children":[{"kind":"a","span":{"start":0,"end":1},"data":{},"children":[{"kind":"b","span":{"start":0,"end":1},"data":{}}]},{"kind":"c","span":{"start":1,"end":2},"data":{}}]}`)
	d, err := DecodeDocument(raw, func(string) Payload { return &nestedPayload{} })
	if err != nil {
		t.Fatal(err)
	}

	if d.NodeCount() != 3 {
		t.Fatal(d.NodeCount())
	}

	for node := range d.Nodes() {
		indexed, ok := d.NodeAt(node.ID())
		if !ok || node != indexed || node.Kind() != string("abc"[node.ID()]) {
			t.Fatal(node)
		}
	}

	a, _ := d.NodeAt(0)
	b, _ := d.NodeAt(1)
	c, _ := d.NodeAt(2)
	if parent, ok := b.Parent(); !ok || parent != a {
		t.Fatal(parent)
	}

	if next, ok := a.NextSibling(); !ok || next != c || a.SubtreeEnd() != 2 {
		t.Fatal(next)
	}

	if _, ok := b.NextSibling(); ok {
		t.Fatal("escaped subtree")
	}

	if _, ok := c.Parent(); ok {
		t.Fatal("root has a parent")
	}

	if _, ok := d.NodeAt(3); ok {
		t.Fatal("out of range")
	}
}
