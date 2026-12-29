"""
Makes aligner.onnx faster and sharper. Run by align.py once, the first time it's needed.

The downloaded model has all its numbers rounded to 8 bits to keep it small. That's fine for
most of it, but the first few layers look at the raw sound, and there the rounding costs both
time (it's a slow operation on normal processors) and precision (it goes deaf on hard songs).
This turns only those layers back into ordinary ones, using the weights already in the file.
"""
import numpy as np
from google.protobuf import descriptor_pb2, descriptor_pool, message_factory

# The few parts of the ONNX format we touch. Everything else passes through untouched.
SHAPES = {
    "Attribute": [("name", 1, "string")],
    "Tensor": [("dims", 1, "int64*"), ("data_type", 2, "int32"), ("float_data", 4, "float*"), ("int32_data", 5, "int32*"), ("name", 8, "string"), ("raw_data", 9, "bytes")],
    "Node": [("input", 1, "string*"), ("output", 2, "string*"), ("name", 3, "string"), ("op_type", 4, "string"), ("attribute", 5, "Attribute*"), ("domain", 7, "string")],
    "Graph": [("node", 1, "Node*"), ("initializer", 5, "Tensor*")],
    "Model": [("graph", 7, "Graph")],
}


def messages():
    f = descriptor_pb2.FileDescriptorProto(name="mini_onnx.proto", package="mini")
    kind = descriptor_pb2.FieldDescriptorProto
    types = {"string": kind.TYPE_STRING, "bytes": kind.TYPE_BYTES, "int32": kind.TYPE_INT32, "int64": kind.TYPE_INT64, "float": kind.TYPE_FLOAT}
    for name, fields in SHAPES.items():
        m = f.message_type.add(name=name)
        for field, number, t in fields:
            many, t = t.endswith("*"), t.rstrip("*")
            d = m.field.add(name=field, number=number, label=kind.LABEL_REPEATED if many else kind.LABEL_OPTIONAL)
            if t in types:
                d.type = types[t]
            else:
                d.type, d.type_name = kind.TYPE_MESSAGE, f".mini.{t}"
    pool = descriptor_pool.DescriptorPool()
    pool.Add(f)
    return message_factory.GetMessageClass(pool.FindMessageTypeByName("mini.Model"))


def value(t):
    kind = {1: np.float32, 2: np.uint8, 3: np.int8}[t.data_type]
    flat = np.frombuffer(t.raw_data, kind) if t.raw_data else np.array(t.float_data if t.data_type == 1 else t.int32_data, kind)
    return flat.reshape(list(t.dims)).astype(np.float32)


def unround(source, target):
    model = messages()()
    model.ParseFromString(source.read_bytes())
    graph = model.graph
    numbers = {t.name: t for t in graph.initializer}
    makes = {o: n for n in graph.node for o in n.output}
    uses = {}
    for n in graph.node:
        for i in n.input:
            uses.setdefault(i, []).append(n)
    changed, spare = 0, []
    for conv in [n for n in graph.node if n.op_type == "ConvInteger"]:
        # what's there: sound -> round -> ConvInteger -> Cast -> Mul (undo the rounding)
        rounding, cast = makes[conv.input[0]], uses[conv.output[0]][0]
        final = uses[cast.output[0]][0]
        scales = makes[next(i for i in final.input if i != cast.output[0])]
        scale = value(numbers[next(i for i in scales.input if i in numbers)])
        weight = value(numbers[conv.input[1]])
        zero = value(numbers[conv.input[3]]) if len(conv.input) > 3 and conv.input[3] else np.zeros(1, np.float32)
        per_filter = (-1,) + (1,) * (weight.ndim - 1)
        weight = (weight - zero.reshape(per_filter)) * scale.reshape(per_filter)

        t = graph.initializer.add(name=f"{conv.name}_full", data_type=1, raw_data=weight.astype("<f4").tobytes())
        t.dims.extend(weight.shape)
        result, sound = final.output[0], rounding.input[0]
        conv.op_type = "Conv"
        del conv.input[:], conv.output[:]
        conv.input.extend([sound, t.name])
        conv.output.append(result)
        spare += [cast.output[0], result + "/undo"]
        final.output[0] = result + "/undo"
        changed += 1
    keep = [n for n in graph.node if n.output[0] not in spare]
    del graph.node[:]
    graph.node.extend(keep)
    part = target.with_suffix(".part")
    part.write_bytes(model.SerializeToString())
    part.replace(target)
    return changed
