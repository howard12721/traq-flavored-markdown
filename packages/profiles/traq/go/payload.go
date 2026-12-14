package traqprofile

import (
	commonmark "github.com/traPtitech/traq-flavored-markdown/packages/plugins/commonmark/go"
	extensions "github.com/traPtitech/traq-flavored-markdown/packages/plugins/extensions/go"
	traq "github.com/traPtitech/traq-flavored-markdown/packages/plugins/traq/go"
	"github.com/traPtitech/traq-flavored-markdown/packages/sdk/go"
)

var payloads = markdown.CombinePayloadFactories(commonmark.NewPayload, extensions.NewPayload, traq.NewPayload)

// NewPayload constructs a typed payload for a node kind in the traQ profile.
func NewPayload(kind string) markdown.Payload {
	return payloads(kind)
}
