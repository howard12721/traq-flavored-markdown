package ast

import (
	"bytes"
	"encoding/json"
	"reflect"
	"testing"
)

type binaryPayload map[string]any

func (*binaryPayload) NodePayload() {}
func binaryFactory(string) Payload  { return new(binaryPayload) }

func TestLayoutRoundTrip(t *testing.T) {
	l, err := CompileLayout([]byte(`[["commonmark.text",{"object":[["value","string"]]}],["custom",{"object":[["items",{"array":{"choice":[{"object":[["type",{"literal":"amount"}],["value","float"]]},{"object":[["type",{"literal":"flag"}],["value","boolean"]]}]}}],["size","uint"],["label",{"nullable":"string"}],["color",{"variants":["red","blue"]}]]}]]`))
	if err != nil {
		t.Fatal(err)
	}

	raw := []byte(`{"source":"日","children":[{"kind":"custom","span":{"start":0,"end":3},"data":{"items":[{"type":"amount","value":1.25},{"type":"flag","value":true}],"size":4294967295,"label":null,"color":"blue"},"children":[{"kind":"commonmark.text","span":{"start":0,"end":3},"data":{"value":"日"}}]}]}`)
	d, err := DecodeDocument(raw, binaryFactory)
	if err != nil {
		t.Fatal(err)
	}

	frame, err := l.Encode(d)
	if err != nil {
		t.Fatal(err)
	}

	if order.Uint16([]byte(frame)[headerSize+recordSize+6:]) != 1 {
		t.Fatal("missing source reference")
	}

	reply, err := l.Decode([]byte(frame), "", binaryFactory)
	if err != nil {
		t.Fatal(err)
	}

	var before, after any
	if json.Unmarshal(raw, &before) != nil || json.Unmarshal(reply.Document.JSON(), &after) != nil || !reflect.DeepEqual(before, after) {
		t.Fatal(string(reply.Document.JSON()))
	}

	cached, err := l.Encode(reply.Document)
	if err != nil || cached != frame {
		t.Fatal(err)
	}

	for i := range len(frame) {
		if _, err := l.Decode([]byte(frame[:i]), "", binaryFactory); err == nil {
			t.Fatalf("accepted truncation at %d", i)
		}
	}

	for _, off := range []int{0, 4, 8, 12, 16, 20, 24, 26, 28, 30, 32, 36, 40, 46, 48, 50, 60, 64} {
		bad := bytes.Clone([]byte(frame))
		bad[off] = 255
		if bad[off] == frame[off] {
			bad[off] = 0
		}

		if _, err := l.Decode(bad, "", binaryFactory); err == nil {
			t.Fatalf("accepted corruption at %d", off)
		}
	}
}

func TestInvalidLayouts(t *testing.T) {
	for _, schema := range []string{`null`, `[["a","bool"]]`, `[["a","uint"],["a","string"]]`, `[["a",{"choice":[{}]}]]`, `[["a",{"object":[["x","uint"],["x","uint"]]}]]`} {
		if _, err := CompileLayout([]byte(schema)); err == nil {
			t.Fatal(schema)
		}
	}
}

func FuzzBinaryFrame(f *testing.F) {
	layout, err := CompileLayout([]byte(`[["commonmark.text",{"object":[["value","string"]]}]]`))
	if err != nil {
		f.Fatal(err)
	}

	f.Add([]byte("TFMB"))
	f.Add(append([]byte("TFMB"), make([]byte, 20)...))
	f.Fuzz(func(t *testing.T, raw []byte) {
		if reply, err := layout.Decode(raw, "", binaryFactory); err == nil {
			frame, err := layout.Encode(reply.Document)
			if err != nil {
				t.Fatal(err)
			}

			if _, err := layout.Decode([]byte(frame), "", binaryFactory); err != nil {
				t.Fatal(err)
			}
		}
	})
}

type textPayload struct {
	Value string `json:"value"`
}

func (*textPayload) NodePayload() {}

func (p *textPayload) DecodeScalar(key, value string) bool {
	if key != "value" {
		return false
	}

	p.Value = value
	return true
}

func TestBinaryScalarOwnership(t *testing.T) {
	layout, err := CompileLayout([]byte(`[["commonmark.text",{"object":[["value","string"]]}]]`))
	if err != nil {
		t.Fatal(err)
	}

	factory := func(string) Payload { return new(textPayload) }

	for _, value := range []string{"日", "<escaped>", ""} {
		draft := &MutableDocument{Source: "日", Children: []MutableNode{{
			Kind: "commonmark.text", Span: Span{End: 3}, Data: &textPayload{Value: value},
		}}}
		doc, err := NewDocument(draft, factory)
		if err != nil {
			t.Fatal(err)
		}
		frame, err := layout.Encode(doc)
		if err != nil {
			t.Fatal(err)
		}
		input := []byte(frame)
		reply, err := layout.Decode(input, "", factory)
		if err != nil {
			t.Fatal(err)
		}

		clear(input)
		node, _ := reply.Document.NodeAt(0)
		if node.record().data.simple == nil {
			t.Fatal("expected a scalar payload")
		}

		raw := node.PayloadJSON()
		raw[0] = '!'

		var payload textPayload
		if err := node.DecodePayload(&payload); err != nil || payload.Value != value {
			t.Fatalf("payload %q: %v", payload.Value, err)
		}

		payload.Value = "changed"
		if err := json.Unmarshal(node.PayloadJSON(), &payload); err != nil || payload.Value != value {
			t.Fatalf("exported payload %q: %v", payload.Value, err)
		}
	}
}
