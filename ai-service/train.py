"""Fine-tune MobileNetV3 on dataset/train, keep the best model on dataset/val."""
import torch
from torch.utils.data import DataLoader
from torchvision import datasets, transforms

from ai_service import MODEL_PATH, TRANSFORM, build_model
from rules import ISSUES

augment = transforms.Compose([transforms.RandomHorizontalFlip(), transforms.RandomRotation(10),
                              transforms.ColorJitter(0.2, 0.2), TRANSFORM])
train = datasets.ImageFolder("dataset/train", augment)
val = datasets.ImageFolder("dataset/val", TRANSFORM)
assert train.classes == val.classes == sorted(ISSUES), "Every class needs images"

device = "cuda" if torch.cuda.is_available() else "cpu"
net = build_model(len(train.classes), pretrained=True).to(device)
for p in net.features.parameters():
    p.requires_grad = False
opt = torch.optim.Adam(net.classifier.parameters(), lr=1e-3)
loss_fn = torch.nn.CrossEntropyLoss()

best = -1.0
for epoch in range(15):
    net.train()
    net.features.eval()  # keep pretrained batch-norm statistics
    for x, y in DataLoader(train, batch_size=16, shuffle=True):
        opt.zero_grad()
        loss_fn(net(x.to(device)), y.to(device)).backward()
        opt.step()
    net.eval()
    with torch.no_grad():
        correct = sum((net(x.to(device)).argmax(1).cpu() == y).sum().item()
                      for x, y in DataLoader(val, batch_size=32))
    acc = correct / len(val)
    print(f"epoch {epoch + 1}: val accuracy {acc:.2%}")
    if acc > best:
        best = acc
        MODEL_PATH.parent.mkdir(exist_ok=True)
        torch.save({"classes": train.classes, "state": net.state_dict()}, MODEL_PATH)
print(f"Saved best model ({best:.2%}) to {MODEL_PATH}")
